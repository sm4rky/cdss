import io
from unittest.mock import Mock
from urllib.error import HTTPError, URLError
from uuid import uuid4

import pytest

from cdss_worker.core.config import Settings
from cdss_worker.messaging.training_api import ApiError, NoRedirect, TrainingApi


def api():
    return TrainingApi(
        Settings(
            _env_file=None,
            rabbitmq_url="amqp://localhost",
            training_worker_token="private-test-token",
        )
    )


def test_claim_sends_valid_empty_json_to_fastify():
    client = api()
    response = Mock()
    response.__enter__ = Mock(return_value=io.StringIO('{"attempt":1}'))
    response.__exit__ = Mock(return_value=False)
    client.opener = Mock()
    client.opener.open.return_value = response
    assert client.request("POST", str(uuid4()), "claim") == {"attempt": 1}
    request = client.opener.open.call_args.args[0]
    assert request.data == b"{}"
    assert request.get_header("Content-type") == "application/json"


@pytest.mark.parametrize("status", [401, 404, 409, 500, 503])
def test_error_bodies_and_credentials_never_escape(status):
    client = api()
    client.opener = Mock()
    client.opener.open.side_effect = HTTPError(
        "private-url", status, "private message", {}, io.BytesIO(b"private server response")
    )
    with pytest.raises(ApiError) as caught:
        client.request("POST", str(uuid4()), "claim")
    assert caught.value.status == status
    assert "private" not in str(caught.value)


def test_transport_error_is_temporary_and_redirects_are_disabled():
    client = api()
    client.opener = Mock()
    client.opener.open.side_effect = URLError("private URL and token")
    with pytest.raises(ApiError) as caught:
        client.request("GET", str(uuid4()), "dataset")
    assert caught.value.temporary
    assert NoRedirect().redirect_request(None, None, 302, "", {}, "http://foreign") is None
