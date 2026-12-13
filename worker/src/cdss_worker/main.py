import logging
import signal

from pydantic import ValidationError

from cdss_worker.core.config import Settings
from cdss_worker.core.logging import configure_logging
from cdss_worker.messaging.connection import ConnectionManager


def main() -> None:
    try:
        settings = Settings()
    except ValidationError as error:
        # hide_input_in_errors prevents secrets from appearing in startup diagnostics.
        raise SystemExit(str(error)) from None
    configure_logging(settings.log_level)
    logger = logging.getLogger(__name__)
    connection = ConnectionManager(settings)
    signal.signal(signal.SIGINT, connection.stop)
    signal.signal(signal.SIGTERM, connection.stop)
    logger.info("Worker starting environment=%s", settings.app_env)
    try:
        connection.run()
    finally:
        logger.info("Worker shutting down")
