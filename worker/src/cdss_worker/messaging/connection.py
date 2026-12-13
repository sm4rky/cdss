import logging
import threading
from concurrent.futures import ThreadPoolExecutor

import pika

from cdss_worker.core.config import Settings
from cdss_worker.messaging.training_job import ACK, TrainingJob


def connect(settings: Settings) -> pika.BlockingConnection:
    parameters = pika.URLParameters(settings.rabbitmq_url.get_secret_value())
    parameters.heartbeat = settings.rabbitmq_heartbeat
    parameters.socket_timeout = settings.rabbitmq_connection_timeout
    parameters.stack_timeout = settings.rabbitmq_connection_timeout + 5
    parameters.blocked_connection_timeout = settings.rabbitmq_connection_timeout
    parameters.connection_attempts = 1
    return pika.BlockingConnection(parameters)


def setup(channel, settings: Settings) -> None:
    channel.exchange_declare(
        exchange=settings.rabbitmq_exchange, exchange_type="topic", durable=True
    )
    channel.queue_declare(
        queue=settings.training_queue,
        durable=True,
        arguments={
            "x-dead-letter-exchange": settings.rabbitmq_exchange,
            "x-dead-letter-routing-key": "training.retry",
        },
    )
    channel.queue_bind(
        queue=settings.training_queue,
        exchange=settings.rabbitmq_exchange,
        routing_key="training.run",
    )
    channel.queue_declare(
        queue=settings.training_queue + ".retry",
        durable=True,
        arguments={
            "x-message-ttl": 30000,
            "x-dead-letter-exchange": settings.rabbitmq_exchange,
            "x-dead-letter-routing-key": "training.run",
        },
    )
    channel.queue_bind(
        queue=settings.training_queue + ".retry",
        exchange=settings.rabbitmq_exchange,
        routing_key="training.retry",
    )
    channel.basic_qos(prefetch_count=1)


logger = logging.getLogger(__name__)


class ConnectionManager:
    """Own all Pika operations; CPU and HTTP jobs cannot block AMQP heartbeats."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.stopping = threading.Event()
        self.job = TrainingJob(settings, self.stopping)
        self.active = None
        self.delivery_channel = None
        self.delivery_tag = None

    def stop(self, *_args) -> None:
        # Signals only set a flag; all Pika operations stay on the owning thread.
        self.stopping.set()

    def run(self) -> None:
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="training-http")
        try:
            self._run()
        finally:
            self.executor.shutdown(wait=True, cancel_futures=True)

    def received(self, channel, method, properties, body):
        self.delivery_channel = channel
        self.delivery_tag = method.delivery_tag
        self.active = self.executor.submit(self.job.handle, body)

    def finish_delivery(self):
        if self.active is None or not self.active.done():
            return
        try:
            outcome = self.active.result()
        except Exception:
            outcome = "RETRY"
            logger.warning("Training job deferred")
        # Delivery tags are scoped to their original channel, never a new connection.
        if self.delivery_channel.is_open and self.delivery_channel.connection.is_open:
            if outcome == ACK:
                self.delivery_channel.basic_ack(delivery_tag=self.delivery_tag)
            else:
                # DLX -> durable retry queue -> TTL -> main queue; no immediate requeue loop.
                self.delivery_channel.basic_nack(delivery_tag=self.delivery_tag, requeue=False)
        self.active = None

    def _run(self) -> None:
        while not self.stopping.is_set():
            connection = None
            try:
                connection = connect(self.settings)
                logger.info("RabbitMQ connection established")
                channel = connection.channel()
                setup(channel, self.settings)
                logger.info("Worker ready for training messages")
                consuming = False
                while not self.stopping.is_set():
                    self.finish_delivery()
                    if not consuming and self.active is None:
                        channel.basic_consume(
                            queue=self.settings.training_queue,
                            on_message_callback=self.received,
                            auto_ack=False,
                        )
                        consuming = True
                    connection.process_data_events(time_limit=1)
                channel.close()
            except (pika.exceptions.AMQPError, OSError) as error:
                # Exception text can include secrets; log only the exception class.
                logger.warning("RabbitMQ connection lost (%s)", type(error).__name__)
            finally:
                if connection and connection.is_open:
                    try:
                        connection.close()
                    except (pika.exceptions.AMQPError, OSError):
                        logger.warning("RabbitMQ close failed")
            if not self.stopping.is_set():
                logger.info("Reconnecting in %s seconds", self.settings.rabbitmq_reconnect_delay)
                self.stopping.wait(self.settings.rabbitmq_reconnect_delay)
