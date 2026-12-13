import pytest
from pydantic import ValidationError

from cdss_worker.core.config import Settings


def test_required_url(monkeypatch):
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_config_and_secret_redaction():
    settings = Settings(_env_file=None, rabbitmq_url="amqp://user:secret@localhost/cdss")
    assert settings.rabbitmq_heartbeat == 60
    assert "secret" not in repr(settings)
