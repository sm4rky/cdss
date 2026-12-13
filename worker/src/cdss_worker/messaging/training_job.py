"""HTTP/CPU work runs off the Pika owning thread; only return an ACK/retry decision."""

import json
import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from uuid import UUID

from cdss_worker.core.config import Settings
from cdss_worker.messaging.training_api import ApiError, TrainingApi
from cdss_worker.training import TrainingInputError, train

logger = logging.getLogger(__name__)
ACK = "ACK"
RETRY = "RETRY"


class TrainingJob:
    def __init__(self, settings: Settings, stopping: threading.Event, api=None, trainer=train):
        self.settings = settings
        self.stopping = stopping
        self.api = api or TrainingApi(settings)
        self.trainer = trainer

    def request(self, method, run_id, action, body=None):
        for retry in range(self.settings.training_http_retries):
            try:
                return self.api.request(method, run_id, action, body)
            except ApiError as error:
                if (
                    not error.temporary
                    or retry == self.settings.training_http_retries - 1
                    or self.stopping.wait(2**retry)
                ):
                    raise
        raise ApiError(503)

    def handle(self, body: bytes) -> str:
        try:
            if len(body) > 4096:
                raise ValueError
            message = json.loads(body)
            if not isinstance(message, dict) or set(message) != {"trainingRunId"}:
                raise ValueError
            run_id = message["trainingRunId"]
            if not isinstance(run_id, str) or str(UUID(run_id)) != run_id.lower():
                raise ValueError
        except (ValueError, TypeError, AttributeError):
            logger.warning("Discarded invalid training message")
            return ACK
        try:
            claim = self.request("POST", run_id, "claim")
        except ApiError as error:
            # RUNNING duplicates can be ACKed: durable DB polling recovers expired leases.
            return ACK if error.status in {404, 409} else RETRY
        if (
            not isinstance(claim, dict)
            or type(claim.get("attempt")) is not int
            or claim["attempt"] < 1
            or type(claim.get("leaseSeconds")) is not int
            or claim["leaseSeconds"] < 5
        ):
            return RETRY
        try:
            attempt = claim["attempt"]
            interval = max(1, claim["leaseSeconds"] / 3)
            if type(attempt) is not int or attempt < 1:
                return RETRY
            payload = self.request("GET", run_id, "dataset")
            with ThreadPoolExecutor(max_workers=1, thread_name_prefix="training-core") as cpu:
                future = cpu.submit(self.trainer, payload)
                while True:
                    try:
                        output = future.result(timeout=interval)
                        break
                    except FutureTimeout:
                        if future.done():
                            output = future.result()
                            break
                        if self.stopping.is_set():
                            return RETRY
                        self.request("POST", run_id, "lease", {"attempt": attempt})
            result = {"attempt": attempt, "status": "SUCCEEDED", **output}
        except ApiError as error:
            if error.status in {404, 409}:
                return ACK
            return RETRY
        except TrainingInputError:
            result = {"attempt": attempt, "status": "FAILED", "errorCode": "TRAINING_INPUT_ERROR"}
        except Exception:
            # Deliberately omit raw exceptions and dataset from both callback and logs.
            result = {"attempt": attempt, "status": "FAILED", "errorCode": "TRAINING_ERROR"}
        try:
            self.request("POST", run_id, "result", result)
            return ACK
        except ApiError as error:
            if error.status in {404, 409}:
                return ACK
            if error.status == 400 and result["status"] == "SUCCEEDED":
                try:
                    self.request(
                        "POST",
                        run_id,
                        "result",
                        {
                            "attempt": attempt,
                            "status": "FAILED",
                            "errorCode": "RESULT_INVALID",
                        },
                    )
                    return ACK
                except ApiError as rejected:
                    return ACK if rejected.status in {404, 409} else RETRY
            return RETRY
