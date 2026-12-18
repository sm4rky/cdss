# Redis-backed API rate limiting

Rate limiting uses @nestjs/throttler 6.8.0, @nest-lab/throttler-storage-redis 1.2.0 and ioredis 5. The adapter is compatible with NestJS 11 and throttler 6. Its maintained package replaces the deprecated unscoped nestjs-throttler-storage-redis package. The installed adapter source uses a single Redis EVAL script for counter increments, expiration and blocking.

The RateLimitGuard runs after existing authentication and clinician guards, before DTO pipes, cache lookups and business operations. Public calculator discovery has an IP guard directly. General authenticated policies use the Cognito subject attached by AccessTokenGuard after token verification. Arbitrary headers, payload IDs and unverified JWT claims are never identity sources. Public assessment policies always use Fastify request.ip, including authenticated callers.

All routes below have the /api/v1 prefix. Each row uses one policy. Specific policies replace the general policy. General policies have separate counters per controller method, shared across resource IDs and query strings.

| Routes | Requests per 60 seconds | Identity | Storage failure |
| --- | --- | --- | --- |
| GET /calculators/public | 120 | IP | Allow |
| GET /calculators/:calculatorId/assessment-form | 60 | IP | Allow |
| POST /calculators/:calculatorId/assessments/preview | 30 | IP | Allow |
| POST /calculators/:calculatorId/assessments | 10 | IP | Allow |
| GET /assessments/stats | 60 | Verified subject | Allow |
| POST /training-runs/preview, including sample counts | 60 | Verified subject | Allow |
| POST /training-runs | 5 | Verified subject | Reject with 503 |
| Other calculator-management, assessment history/detail/feedback, training list/detail/cancel/accept, auth ensure/me, push and notification routes | 120 per endpoint | Verified subject | Allow |

The existing training preview query uses validated, debounced configuration, disables query retries and does not poll. Its 60-request policy aggregates configuration changes into one user bucket. Existing cache hits consume the same rate-limit budget as cache misses.

Counter keys combine the cdss:rate-limit:v1 namespace, a stable policy ID and SHA-256 of the identity type plus verified identity. The adapter adds its policy name and hits/blocked suffixes. Raw URLs, resource IDs and query values never generate independent counters. The application cache is not used for enforcement.

The adapter implements a first-request-anchored fixed counter window of 60,000 ms. Exceeding the limit creates a separate 60,000 ms block from that request. Rejected requests still increment the hit counter, and a counter expiration does not end a still-active block. A request after the block expires can be blocked again if its active counter is already over budget. This is the adapter's standard counter-and-block behavior, rather than a sliding window.

Exceeded requests return 429 with Retry-After in seconds until the active block expires. X-RateLimit-Limit, X-RateLimit-Remaining and X-RateLimit-Reset are included on successful storage responses. Reset is remaining counter-window seconds. CORS exposes these headers to configured allowed origins. Infrastructure failures return 503 only for training creation. Other covered endpoints temporarily lose distributed protection and remain available. Memory exhaustion under noeviction follows the same failure policy. Storage warnings are throttled to one per category per 30 seconds. No process-local fallback is used.

The separate redis-rate-limit service uses redis:7-alpine, a 32 MB Redis maxmemory limit, a 96 MB container memory limit, noeviction, password authentication, an authenticated health check and localhost-only port 6380. RDB and AOF are disabled and no volume is added. Counter state resets after restart. Disposable cache Redis retains its existing 128 MB allkeys-lru configuration on port 6379. A separate database number would not provide equivalent memory isolation.

Add a private REDIS_RATE_LIMIT_PASSWORD to the existing root .env before Compose commands. Add RATE_LIMIT_ENABLED=true and RATE_LIMIT_REDIS_URL to the existing api/.env to enable enforcement. Environment files are not overwritten by this implementation. Production deployment must explicitly set RATE_LIMIT_ENABLED=true and provision the separate Redis service.

Local URL format is redis://default:ENCODED_PASSWORD@127.0.0.1:6380/0. A containerized API uses redis-rate-limit:6379. URL-encode credentials. rediss:// enables TLS. Keep secrets outside version control. Compose interprets dollar signs in unquoted values, so single-quote secrets containing literal dollar signs. Start with docker compose up -d redis redis-rate-limit, then inspect docker compose ps. Changing the infrastructure password requires matching the API URL and recreating the Redis service, which resets counters.

Connection setup and individual Redis commands have 1,000 ms timeouts. Offline queuing is disabled, command retries are disabled and reconnect attempts are spaced by 2,000 ms. Startup remains available during storage outages according to endpoint failure policy. Shutdown disconnects the dedicated client.

API_TRUSTED_PROXY_CIDRS defaults to empty, which means Fastify ignores forwarding headers. When a production reverse proxy or load balancer is selected, supply only its explicit source IPs or tightly scoped CIDRs. For a same-host reverse proxy, use the actual loopback source address. Unrestricted trust and /0 ranges are rejected. Restrict the API listener/security group so only the trusted proxy can reach it. The proxy must overwrite untrusted forwarding headers or append a trustworthy chain. Do not trust a network containing untrusted clients. This repository does not provision AWS networking or select a production load balancer.

GET /training-runs/events is excluded to preserve authenticated long-lived SSE streams, heartbeat delivery and reconnect behavior. No SSE event consumes an HTTP request counter. Internal worker routes POST /internal/training-runs/:id/claim, GET /internal/training-runs/:id/dataset, POST /internal/training-runs/:id/lease and POST /internal/training-runs/:id/result are excluded and retain TrainingWorkerGuard authentication. There are currently no infrastructure health-check API routes. Future health endpoints should remain outside these business-route guards. RATE_LIMIT_EXCLUDED_CONTROLLERS centralizes explicit exclusions for guarded controllers.

Token verification precedes user-based policies. Invalid-token traffic does not consume a user bucket. Network-level protection of authentication processing and production network isolation remain deployment responsibilities.

Validation in the local environment passed 135 unit tests, 70 HTTP/PostgreSQL regression tests across nine suites and a temporary live Redis integration test across two Nest instances. The live test accepted 120 of 121 concurrent public requests for one IP and rejected one with 429, checked query/header isolation, independent identities, adapter expiration using a shortened test window, cache-Redis isolation, fail-open reads, fail-closed training creation and restart recovery. The configured production policy windows remain 60,000 ms. Real Redis health, authentication, localhost binding, memory limits, noeviction and disabled persistence were inspected. Memory exhaustion was simulated as a storage error in automated tests, without filling Redis memory. The temporary live script was removed.

Push PostgreSQL integration suites require PUSH_TEST_DATABASE_URL and were unavailable. Actual worker-to-broker execution, production proxy networking and a full 60-second HTTP block expiration were not exercised in this phase. Existing training-clinician test lint violations remain in async test stubs and loosely typed mocks. The dedicated new rate-limit files and HTTP tests pass lint. No performance benchmark was claimed.

The live Redis service was started with a generated process-only test password. Existing local environment files were preserved. Configure your own root password and matching API URL before enabling enforcement locally, then run docker compose up -d redis-rate-limit to apply that configuration. The deployment must supply stable private credentials.

Files added are api/src/rate-limit/rate-limit.constants.ts, rate-limit.guard.ts, rate-limit.guard.spec.ts, rate-limit.module.ts, rate-limit.storage.ts and trusted-proxy.ts, plus api/test/rate-limit.e2e-spec.ts and this document.

Files updated are docker-compose.yml, root .env.example, api/.env.example, api/package.json, api/package-lock.json, api/src/app.module.ts, api/src/main.ts, api/src/cors.config.ts, api/src/auth/auth.module.ts, api/src/auth/auth.controller.ts, api/src/calculators/calculators.controller.ts, api/src/calculators/calculator-management.controller.ts, api/src/assessments/assessments.controller.ts, api/src/training/training.controller.ts, api/src/push/push.controller.ts, api/src/push/notifications.controller.ts, api/test/training-clinician.e2e-spec.ts and api/test/training-events.e2e-spec.ts. The two existing controller-only test modules now import RateLimitModule so their dependency injection matches production wiring.
