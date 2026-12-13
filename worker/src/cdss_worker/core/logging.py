import logging
import time


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler()
    formatter = logging.Formatter(
        "%(asctime)sZ %(levelname)s %(name)s correlationId=%(correlation_id)s %(message)s",
        defaults={"correlation_id": "-"},
    )
    formatter.converter = time.gmtime
    handler.setFormatter(formatter)
    logging.basicConfig(level=level, handlers=[handler], force=True)
    # Third-party debug/error messages can contain connection parameters.
    logging.getLogger("pika").setLevel(logging.CRITICAL)
