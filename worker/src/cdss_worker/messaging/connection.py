import logging
import threading

import pika

from cdss_worker.core.config import Settings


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


logger = logging.getLogger(__name__)


class ConnectionManager:
    """Own the Pika connection and service heartbeats until job consumers exist."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.stopping = threading.Event()

    def stop(self, *_args) -> None:
        # Signals only set a flag; all Pika operations stay on the owning thread.
        self.stopping.set()

    def run(self) -> None:
        while not self.stopping.is_set():
            connection = None
            try:
                connection = connect(self.settings)
                logger.info("RabbitMQ connection established")
                channel = connection.channel()
                setup(channel, self.settings)
                logger.info("Worker ready; waiting for job handlers to be added")
                while not self.stopping.is_set():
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
