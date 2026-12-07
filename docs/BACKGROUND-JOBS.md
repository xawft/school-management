# Background Jobs

## Architecture

The queue is PostgreSQL-backed — the `jobs` table is the only durable source of work. `services/jobs/job-store.service.ts` implements the provider's `DurableJobStore` contract:

- **Claiming**: `claim(workerId, leaseSeconds)` uses a transaction with `FOR UPDATE SKIP LOCKED`, sets `locked_at`/`locked_by`, and also recovers expired leases (jobs whose lease lapsed return to the queue).
- **Completion**: `complete` clears worker ownership and stores the result. `retryOrFail` records the error and schedules a bounded retry respecting `max_attempts`; retries use exponential backoff (capped at 30 minutes).
- **Idempotency**: `enqueue` requires a stable `idempotencyKey`; a unique constraint makes re-enqueueing a no-op (`deduplicated: true`). Handlers are written to be idempotent because a lease expiry can re-run a completed job.

The store is exposed through `PostgresJobQueueProvider` from the provider package. No in-memory queue is used.

## Job types

| Type | Handler | Purpose |
| --- | --- | --- |
| `email.outbox` | `processEmailOutbox(25)` | Drains the `email_outbox` through the Brevo provider |
| `communication.send` | `processEmailOutbox(50)` | Sends scheduled communication emails |
| `invoice.generate` | retry path of invoice batches | Re-runs failed invoice-generation items |

## Invocation (serverless-compatible)

There is no assumed always-on process. `workers/job-worker.ts` exports `runJobWorkerTick()` (claim one job, run, complete/retry) and `runWorkerLoop(maxTicks)`.

- **Cron/HTTP**: `POST /api/v1/jobs/tick?maxTicks=10` claims and processes up to `maxTicks` jobs per call. It requires authentication plus the `jobs.manage` permission; point your platform's scheduled task (or an admin) at it on an interval.
- **Long-running process**: a Node worker may loop `runWorkerLoop` on a timer. `workers/email-worker.ts` wraps the email-specific loop.

## Email outbox

Email is sent only through the outbox: services first persist an `email_outbox` row (with priority and quota tracking via `email_quota`), then the worker renders the template and sends via Brevo with a stable idempotency key. Transient failures retry with bounded attempts; duplicate sends are prevented by database constraints. In-app notifications are written independently of email, so a failed email never erases a notification. No plain-text passwords or credentials are ever emailed.
