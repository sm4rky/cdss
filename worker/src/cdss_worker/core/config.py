from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    app_env: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    rabbitmq_url: SecretStr
    rabbitmq_exchange: str = "cdss"
    rabbitmq_heartbeat: int = 60
    rabbitmq_connection_timeout: int = 10
    rabbitmq_reconnect_delay: int = 5
    training_queue: str = "cdss.training"
    training_api_url: str = "http://127.0.0.1:3001/api/v1"
    training_worker_token: SecretStr
    training_http_timeout: int = Field(default=10, ge=1, le=120)
    training_http_retries: int = Field(default=3, ge=1, le=5)

    @field_validator("training_worker_token")
    @classmethod
    def token_valid(cls, value: SecretStr) -> SecretStr:
        token = value.get_secret_value()
        if not token or any(c.isspace() for c in token):
            raise ValueError("A nonempty worker token without whitespace is required")
        return value

    @field_validator("training_api_url")
    @classmethod
    def api_url_valid(cls, value: str) -> str:
        url = urlsplit(value)
        if (
            url.scheme not in {"http", "https"}
            or not url.hostname
            or url.username
            or url.password
            or url.query
            or url.fragment
            or url.path.rstrip("/") != "/api/v1"
        ):
            raise ValueError("Training API URL must end in /api/v1 and contain no credentials")
        return value.rstrip("/")
