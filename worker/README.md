# CDSS Python Worker



Python 3.12 worker with an independent [offline ordinal training core](TRAINING.md). The messaging entry point connects to RabbitMQ, declares the durable topic exchange, services heartbeats, and waits for job handlers to be added. It creates no queues or consumers and does not read or discard messages. NestJS owns business logic and database access. The offline training command requires no broker or HTTP server.



## Install and run locally (PowerShell)



Install uv using the official instructions at https://docs.astral.sh/uv/getting-started/installation/ if it is not on PATH. uv can provision Python 3.12.



```powershell

cd D:\Project\ibcs\worker

uv sync --locked

# Only copy when .env does not already exist; preserve local credentials.

Copy-Item .env.example .env

uv run --locked python -m cdss_worker

```



Run from `worker/` so settings load its `.env`; process environment overrides that file. Use the host `localhost` for local execution. Ctrl+C stops the worker cleanly.



## RabbitMQ and Docker



From the repository root, create `.env` from `.env.example` only if it does not exist. Match the existing local broker credentials and virtual host; percent-encode special characters in URLs. Changing initialization environment values does not update an account already stored in a broker volume.



```powershell

cd D:\Project\ibcs

docker compose up -d rabbitmq

docker compose --profile worker up -d --build rabbitmq worker

docker compose logs -f worker

docker compose stop worker rabbitmq

```



Management UI: http://localhost:15672. Credentials are configured in root `.env`. AMQP port 5672 and management port 15672 bind only to localhost. The worker profile is optional. `RABBITMQ_WORKER_URL` uses the service hostname `rabbitmq` inside Docker. The image uses Python 3.12 slim, uv 0.9.17, the frozen lockfile without development dependencies, and UID 10001. Python runs directly as PID 1 and exposes no port.



Successful startup logs `RabbitMQ connection established` and `Worker ready; waiting for job handlers to be added`. Stopping the worker logs `Worker shutting down`; inspect its container exit code to verify a clean stop. No request CLI or public debug endpoint is provided.



## Environment



| Variable | Purpose / default |

| --- | --- |

| `APP_ENV` | Worker environment: development, test, production; default development |

| `LOG_LEVEL` | Worker standard uppercase logging level; default INFO |

| `RABBITMQ_URL` | Required worker AMQP URL; required API URL when enabled |

| `RABBITMQ_ENABLED` | API only, default false |

| `RABBITMQ_EXCHANGE` | Durable topic exchange, default cdss |

| `RABBITMQ_HEARTBEAT` | Seconds, default 60, range 1–3600 |

| `RABBITMQ_CONNECTION_TIMEOUT` | Seconds, default 10, range 1–60; worker stack timeout adds 5 seconds |

| `RABBITMQ_RECONNECT_DELAY` | Seconds, default 5, range 1–60 |

| `RABBITMQ_USER`, `RABBITMQ_PASSWORD`, `RABBITMQ_VHOST` | Compose broker initialization; vhost defaults to cdss |

| `RABBITMQ_WORKER_URL` | Compose worker connection URL using rabbitmq hostname |



Existing API `.env` configuration is preserved. API startup never awaits broker availability. Disabled/unavailable messaging reports false through `isAvailable()`; publication fails clearly instead of buffering offline messages. Connection and channel recovery use bounded delays. Logs omit credentials and message bodies.



## Integration points for the next commit



A future NestJS TrainingModule can import RabbitmqModule and inject RabbitmqService. `publish(message, routingKey)` serializes the supplied object as UTF-8 JSON, sets persistence and mandatory routing, and resolves only after publisher confirmation. Unroutable messages, broker nacks, and confirmation timeouts reject. A timeout leaves delivery uncertain.



Message structure and business validation belong to the future module that produces or receives that message. RabbitMQ infrastructure imposes no payload fields or envelope. An internal AMQP message ID is generated only to match mandatory returns to the publishing call. There is currently no receiver, training DTO, queue, binding, or consumer.

Python's `messaging.connection.ConnectionManager` owns Pika operations on one thread. `connect` applies heartbeat/timeouts; `setup` declares only the shared exchange. Future job consumers should be integrated into this lifecycle with explicit payload validation, manual acknowledgments, and confirmed result publication. CPU-intensive optimization must execute separately from the messaging thread to avoid blocking heartbeats. No executor, scheduler, or placeholder handler is included now.



## Dependencies



Pika provides AMQP connectivity; pydantic-settings/Pydantic load typed environment settings. The offline core uses NumPy and SciPy; pandas and scikit-learn remain available for future work. pytest and Ruff are development-only tools. NestJS uses amqplib and amqp-connection-manager with its existing configuration, logging, and validation conventions. Both dependency lockfiles are retained.



## Checks



```powershell

cd D:\Project\ibcs\worker

uv run --locked pytest

uv run --locked ruff check .

uv run --locked ruff format --check .

cd ..\api

npm.cmd test -- --runInBand

npm.cmd run typecheck

npm.cmd run build

npx.cmd eslint src/rabbitmq/**/*.ts test/rabbitmq-availability.e2e-spec.ts

npx.cmd prettier --check src/rabbitmq test/rabbitmq-availability.e2e-spec.ts

npm.cmd run test:e2e -- --runInBand rabbitmq-availability

```



These checks require no live RabbitMQ. The HTTP regression test uses stubbed persistence and an unreachable broker address. The full existing backend end-to-end suite requires a migrated disposable PostgreSQL database, configured explicitly through DATABASE_URL; do not use application data for those tests.



For a live connection check, run the Docker commands above and inspect startup/shutdown logs. To verify reconnect in a development environment, stop only RabbitMQ, observe worker connection-loss/retry logs, start RabbitMQ again, and observe reconnection without restarting the worker. Do not delete queues or volumes.



## Troubleshooting and scope



Check Docker health and ports on connection refusal. Check URL credentials and virtual host on authentication failure. Use localhost on the host and rabbitmq inside Compose. Exchange declaration conflicts require matching exchange names/types; inspect existing topology without deleting data. For dependency installation problems, check Python 3.12, uv, and access to package registries; do not hand-edit the lockfile.



The offline training core is documented in [TRAINING.md](TRAINING.md). No frontend, assessment API, training endpoints, SSE, database migration, or AWS infrastructure is added. Durable business retries, outbox, execution leases, cancellation, and idempotent run claims remain future work. See [implementation notes](../docs/worker-phase1.md) for the messaging foundation's verification results.

