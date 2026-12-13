# CDSS Python Worker



Python 3.12 worker with an independent [offline ordinal training core](TRAINING.md) and a live training consumer. See [step 2B setup and delivery semantics](../docs/training-phase2b.md) for local execution. NestJS owns snapshots and database access. The offline training command still requires no broker or HTTP server.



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



Successful startup logs `RabbitMQ connection established` and `Worker ready for training messages`. Configure TRAINING_API_URL and TRAINING_WORKER_TOKEN before starting the consumer. Stopping the worker logs `Worker shutting down`; forced shutdown leaves unacknowledged deliveries and leases recoverable.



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



NestJS TrainingModule uses the existing confirmed publisher. `publish(message, routingKey)` serializes UTF-8 JSON with persistence and mandatory routing. Unroutable messages, broker nacks, and confirmation timeouts reject; the database dispatcher retries uncertain delivery.



Training messages contain only `trainingRunId`. A durable main queue and durable TTL retry queue are declared by publisher and consumer. Internal AMQP message IDs correlate publisher returns; database run/attempt state supplies deduplication and fencing.

Python's `messaging.connection.ConnectionManager` owns all Pika operations on one thread. HTTP and training execute outside that thread, preserving heartbeat processing. Prefetch is one. The worker claims a run, reads its snapshot, renews its attempt lease, executes the core and submits a terminal callback before ACK. Transient errors use bounded HTTP retries and a delayed broker retry queue.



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



The offline core is documented in [TRAINING.md](TRAINING.md); live dispatch, attempts, leases and callbacks are documented in [step 2B](../docs/training-phase2b.md). Clinician training APIs, model creation/publication from a result, frontend, SSE and cancellation remain future work. The original [messaging foundation notes](../docs/worker-phase1.md) describe the earlier phase.

