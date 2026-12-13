import json
import threading
from concurrent.futures import Future
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest

from cdss_worker.core.config import Settings
from cdss_worker.messaging.connection import ConnectionManager
from cdss_worker.messaging.training_api import ApiError
from cdss_worker.messaging.training_job import ACK, RETRY, TrainingJob
from cdss_worker.training import TrainingInputError


def job(api=None, trainer=None):
    settings = Settings(
        _env_file=None,
        rabbitmq_url="amqp://localhost",
        training_worker_token="test-token",
        training_http_retries=2,
    )
    stopping = Mock(spec=threading.Event)
    stopping.wait.return_value = False
    stopping.is_set.return_value = False
    api = api or Mock()
    api.request.side_effect = [{"attempt": 1, "leaseSeconds": 30}, {"snapshot": True}, {}]
    return TrainingJob(
        settings,
        stopping,
        api,
        trainer
        or Mock(
            return_value={
                "proposedFormula": {},
                "report": {},
            }
        ),
    )


def body():
    return json.dumps({"trainingRunId": str(uuid4())}).encode()


def test_happy_path_acks_only_after_result_response():
    task = job()
    assert task.handle(body()) == ACK
    assert [c.args[2] for c in task.api.request.call_args_list] == ["claim", "dataset", "result"]
    result = task.api.request.call_args.args[3]
    assert result["attempt"] == 1 and result["status"] == "SUCCEEDED"


@pytest.mark.parametrize("status,outcome", [(404, ACK), (409, ACK), (401, RETRY), (500, RETRY)])
def test_claim_errors_distinguish_duplicates_from_temporary_failures(status, outcome):
    task = job()
    task.api.request.side_effect = ApiError(status)
    assert task.handle(body()) == outcome
    task.trainer.assert_not_called()
    if status == 500:
        task.stopping.wait.assert_called_once_with(1)


@pytest.mark.parametrize(
    "exception,code",
    [
        (TrainingInputError("private dataset"), "TRAINING_INPUT_ERROR"),
        (RuntimeError("private exception"), "TRAINING_ERROR"),
        (TimeoutError("private timeout"), "TRAINING_ERROR"),
    ],
)
def test_permanent_training_errors_are_sanitized_and_committed(exception, code):
    task = job(trainer=Mock(side_effect=exception))
    assert task.handle(body()) == ACK
    assert task.api.request.call_args.args[3] == {
        "attempt": 1,
        "status": "FAILED",
        "errorCode": code,
    }


def test_result_response_lost_is_retried_idempotently():
    task = job()
    task.api.request.side_effect = [
        {"attempt": 1, "leaseSeconds": 30},
        {},
        ApiError(503),
        {"alreadyCompleted": True},
    ]
    assert task.handle(body()) == ACK
    calls = task.api.request.call_args_list
    assert calls[-1].args == calls[-2].args


def test_result_unavailable_goes_to_delayed_retry_not_ack():
    task = job()
    task.api.request.side_effect = [
        {"attempt": 1, "leaseSeconds": 30},
        {},
        ApiError(503),
        ApiError(503),
    ]
    assert task.handle(body()) == RETRY


def test_stale_attempt_result_is_safe_to_ack():
    task = job()
    task.api.request.side_effect = [{"attempt": 1, "leaseSeconds": 30}, {}, ApiError(409)]
    assert task.handle(body()) == ACK


def test_invalid_result_becomes_permanent_failure():
    task = job()
    task.api.request.side_effect = [{"attempt": 1, "leaseSeconds": 30}, {}, ApiError(400), {}]
    assert task.handle(body()) == ACK
    assert task.api.request.call_args.args[3]["errorCode"] == "RESULT_INVALID"


@pytest.mark.parametrize("message", [b"bad", b"[]", b"{}", b'{"trainingRunId":"bad"}', b"x" * 5000])
def test_malformed_messages_are_dropped_without_api_or_training(message):
    task = job()
    assert task.handle(message) == ACK
    task.api.request.assert_not_called()


def test_channel_operations_are_performed_only_by_connection_owner():
    task = job()
    manager = ConnectionManager(task.settings)
    manager.executor = Mock()
    future = Future()
    manager.executor.submit.return_value = future
    channel = Mock(is_open=True)
    manager.received(channel, SimpleNamespace(delivery_tag=12), None, body())
    manager.finish_delivery()
    channel.basic_ack.assert_not_called()
    future.set_result(ACK)
    manager.finish_delivery()
    channel.basic_ack.assert_called_once_with(delivery_tag=12)
    manager.delivery_channel = Mock(is_open=False)
    manager.active = Future()
    manager.active.set_result(ACK)
    manager.finish_delivery()
    manager.delivery_channel.basic_ack.assert_not_called()


def test_temporary_failures_use_dlx_without_hot_requeue():
    task = job()
    manager = ConnectionManager(task.settings)
    manager.delivery_channel = Mock(is_open=True)
    manager.delivery_tag = 7
    manager.active = Future()
    manager.active.set_result(RETRY)
    manager.finish_delivery()
    manager.delivery_channel.basic_nack.assert_called_once_with(delivery_tag=7, requeue=False)


def test_running_fit_renews_its_attempt_lease_before_saving_result():
    release_fit = threading.Event()
    task = job(
        trainer=lambda _payload: (
            release_fit.wait(5)
            and {
                "proposedFormula": {},
                "report": {},
            }
        )
    )

    def respond(method, run_id, action, value):
        if action == "claim":
            return {"attempt": 2, "leaseSeconds": 5}
        if action == "lease":
            assert value == {"attempt": 2}
            release_fit.set()
        return {}

    task.api.request.side_effect = respond
    assert task.handle(body()) == ACK
    assert [call.args[2] for call in task.api.request.call_args_list] == [
        "claim",
        "dataset",
        "lease",
        "result",
    ]
