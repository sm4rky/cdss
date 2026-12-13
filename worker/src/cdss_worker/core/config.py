from typing import Literal

from pydantic import SecretStr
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
