import pytest
from pydantic import ValidationError

from cdss_worker.core.config import Settings


def test_required_url(monkeypatch):
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_config_and_secret_redaction():
    settings = Settings(
        _env_file=None,
        rabbitmq_url="amqp://user:secret@localhost/cdss",
        training_worker_token="private-token",
    )
    assert settings.rabbitmq_heartbeat == 60
    assert "secret" not in repr(settings)
    assert "private-token" not in repr(settings)


@pytest.mark.parametrize("token", ["", "has space", "has\nnewline"])
def test_worker_token_is_required_and_validated(token):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, rabbitmq_url="amqp://localhost", training_worker_token=token)
