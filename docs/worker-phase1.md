# CDSS worker infrastructure



This change keeps the reusable RabbitMQ/Python foundation and removes the development greeting flow. Run commands and configuration are documented in [worker/README.md](../worker/README.md).



## Remaining components



- NestJS RabbitmqModule exports RabbitmqService for later business modules. It provides background connection recovery, exchange readiness, active-channel JSON publishing with mandatory routing and publisher confirms, and shutdown hooks.

- The publisher accepts a JSON object without prescribing message fields. Business contracts belong to the future producing/receiving modules.

- Python settings, logging, entry point, and ConnectionManager maintain a RabbitMQ connection and service heartbeats without creating queues, bindings, consumers, or job handlers.

- Docker Compose retains RabbitMQ, its persistent storage and localhost bindings, and the optional worker profile. Python 3.12, the non-root Dockerfile, and both dependency lockfiles are retained.



## Removed components



- API development CLI and its package script; request/response waiting map and greeting-specific service methods, types, payload, and factory.

- Python greeting handler, its package initializer, the old consumer, response publisher, schemas, and greeting-specific tests.

- All obsolete queue/routing environment examples and current run instructions for the removed workflow.



No local credentials or broker queues were edited or removed. No Docker volume operation, application database change, frontend change, assessment API change, staging, or commit is part of this cleanup.



## Future TrainingModule integration



Import RabbitmqModule, inject RabbitmqService, and supply a message object and routing key to confirmed publishing. Define and bind real job queues only when their receiving handlers exist. Receivers must validate each actual type/version/payload; the infrastructure does not impose a business schema. Python job execution will plug into its connection lifecycle, keeping CPU-intensive work separate from heartbeat processing. This foundation provides no exactly-once business guarantee, outbox, leases, retries, cancellation, or training implementation.



## Cleanup verification



Verified on December 12, 2026 for the cleaned implementation:

| Check | Result |
| --- | --- |
| Worker pytest | 6 passed (settings, heartbeat/timeouts, idle lifecycle, reconnect delay, shutdown) |
| Ruff lint and format check | Passed |
| NestJS unit tests | 3 suites, 13 passed (confirms, broker nacks, mandatory returns, unavailable publishing) |
| HTTP regression with unreachable broker | 1 passed; existing calculator route still returns HTTP 200 |
| Backend typecheck and build | Passed |
| ESLint and Prettier on affected TypeScript | Passed |
| Docker worker build/start | Passed with the committed frozen lockfile |
| Live NestJS connection | Exchange publisher reached readiness and closed cleanly, without queues or consumers |
| Worker broker stop/start | Connection loss, bounded retries, and automatic reconnection observed without restarting worker |
| Worker SIGTERM shutdown | Exit code 0 |
| Repository reference scan | No obsolete CLI, greeting, routing, or environment identifiers found in tracked/untracked non-ignored files |
| Git whitespace check | Passed |

The full PostgreSQL-backed backend suite was not rerun for this cleanup; the relevant broker-outage HTTP test uses stubbed persistence and was executed separately. No live job processing or cross-language business message protocol exists to verify yet. Confirmation behavior is covered with mocked AMQP channels; the live NestJS check verifies connection/readiness/shutdown only.

Docker checks reused the existing development broker configuration through `.env.example`; local credential files were left unchanged. Worker and RabbitMQ were initially stopped and were stopped again after verification. No queue deletion, volume lifecycle operation, PostgreSQL operation, or schema migration was executed.


## Publisher simplification

Removed message.dto.ts and its schema tests. Publishing now accepts an object and routing key, without requiring messageId, correlationId, type, schemaVersion, timestamp, or payload fields in the body. The AMQP message ID used to track mandatory returns is internal transport metadata. Configuration only reads environment values, applies agreed defaults, and converts primitive types. Custom URL, length, and numeric range validators were removed from both applications.

Configuration simplification: removed the custom NestJS configuration validation helpers and corresponding rejection test, plus Python custom URL/range constraints and their tests. Standard typed settings and secret redaction remain.
