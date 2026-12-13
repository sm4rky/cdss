from unittest.mock import Mock, patch

import pika

from cdss_worker.core.config import Settings
from cdss_worker.messaging.connection import ConnectionManager, connect


def settings():
    return Settings(_env_file=None, rabbitmq_url="amqp://localhost")


def test_connection_timeouts_and_heartbeat():
    with patch("cdss_worker.messaging.connection.pika.BlockingConnection") as factory:
        connect(settings())
    parameters = factory.call_args.args[0]
    assert parameters.heartbeat == 60
    assert parameters.socket_timeout == 10
    assert parameters.stack_timeout == 15
    assert parameters.blocked_connection_timeout == 10
    assert parameters.connection_attempts == 1


def test_idle_worker_services_heartbeats_and_closes_without_consuming():
    manager = ConnectionManager(settings())
    connection = Mock()
    connection.process_data_events.side_effect = lambda **_kwargs: manager.stop()
    with patch("cdss_worker.messaging.connection.connect", return_value=connection):
        manager.run()
    channel = connection.channel.return_value
    channel.exchange_declare.assert_called_once_with(
        exchange="cdss", exchange_type="topic", durable=True
    )
    channel.queue_declare.assert_not_called()
    channel.queue_bind.assert_not_called()
    channel.basic_consume.assert_not_called()
    connection.process_data_events.assert_called_once_with(time_limit=1)
    channel.close.assert_called_once()
    connection.close.assert_called_once()


def test_connection_loss_waits_before_reconnecting():
    manager = ConnectionManager(settings())
    first, second = Mock(), Mock()
    first.process_data_events.side_effect = pika.exceptions.AMQPConnectionError()
    second.process_data_events.side_effect = lambda **_kwargs: manager.stop()
    with (
        patch("cdss_worker.messaging.connection.connect", side_effect=[first, second]) as factory,
        patch.object(manager.stopping, "wait", return_value=False) as wait,
    ):
        manager.run()
    assert factory.call_count == 2
    wait.assert_called_once_with(5)
    first.close.assert_called_once()
    second.close.assert_called_once()


def test_stop_before_start_never_connects():
    manager = ConnectionManager(settings())
    manager.stop()
    with patch("cdss_worker.messaging.connection.connect") as factory:
        manager.run()
    factory.assert_not_called()
