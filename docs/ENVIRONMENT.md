# Environment Configuration

Set these on the server only. Never prefix secrets with `NEXT_PUBLIC_`; never commit real credentials. See `.env.example` for placeholders.

## Database (required)

| Variable | Purpose |
| --- | --- |
| `SUPABASE_DB_URL` or `DATABASE_URL` | Postgres connection string used by Drizzle (`SUPABASE_DB_URL` takes precedence, then `DATABASE_URL`, then `POSTGRES_URL`). |

The client is created lazily on first query, so builds and static analysis succeed without a live database.

## Application

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` / `APP_URL` | Public base URL used for Paystack callback URLs. |

## Cloudflare R2 (document storage — required for uploads/downloads)

| Variable | Purpose |
| --- | --- |
| `R2_ACCOUNT_ID` | Account id (default endpoint is derived from it). |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | S3-compatible credentials. |
| `R2_BUCKET_NAME` | Private bucket for student documents. |
| `R2_ENDPOINT` | Optional explicit endpoint override. |
| `R2_PUBLIC_URL` | Unused — documents are private; downloads use short-lived signed URLs. |

Credentials are validated when the storage provider is first used, not at build time. Without them, document upload/download endpoints fail at runtime but nothing else breaks.

## Brevo (transactional email — required for email delivery)

| Variable | Purpose |
| --- | --- |
| `BREVO_API_KEY` | API key for the transactional outbox worker. |
| `BREVO_SENDER_EMAIL` | Verified sender address. |
| `BREVO_SENDER_NAME` | Optional display name (default "School Management"). |

Email is sent only by the outbox worker; a missing key means queued email stays pending — in-app notifications still work.

## Paystack (optional online payments)

| Variable | Purpose |
| --- | --- |
| `PAYSTACK_SECRET_KEY` | Server-side initialization, verification and webhook signature checks. |
| `PAYSTACK_PUBLIC_KEY` | Client-side popup integration, if the frontend uses it. |

Online payments are disabled by the `school_settings.allow_online_payments` flag regardless of key availability; without the secret key, Paystack features fail at runtime while cash/bank-transfer flows work.

## Redis (optional cache)

| Variable | Purpose |
| --- | --- |
| `REDIS_URL` | When set, the cache provider uses Redis; otherwise an in-process memory cache is used (not shared across serverless instances). |

Cache is only used for non-authoritative data; permissions, sessions, balances and payment status are never cached.
