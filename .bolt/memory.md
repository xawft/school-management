# Project memory

## Product intent & audience

- School Management System (SMS) backend built inside the existing Bolt project; full production-grade API + services, not a demo.
- Roles: staff, principal, vice-principal, bursar, teacher, parent, student — each has a dedicated dashboard.
- Domain scope: enrollments, fees/invoices, payments (cash, bank transfer, Paystack), results workflow, promotion, expenses, communications, notifications, background jobs, documents/uploads.

## Brand personality & voice

- (No branding UI guidance inferred yet; frontend is existing and preserved.)

## Visual design & UX direction

- Existing frontend screens are kept intact; mock data is removed only once the real API for that screen is ready.
- Dashboards are role-specific (7 roles).

## Decisions, constraints & rationale

- Stack: Next.js, Drizzle + PostgreSQL (Supabase), Tailwind, shadcn/ui, lucide-react; V2.3 schema is authoritative — do not invent an alternative schema.
- Three Supabase migrations applied (tables, keys/indexes, RBAC + settings seed); code matches live schema.
- Architecture: business logic in services (not route handlers), per-resource routes/DTOs/services, shared infrastructure for errors/validation/pagination/transactions/rate limiting/audit logging/permission guards.
- Financial integrity rules: integer kobo for all money; payments post + allocate inside DB transactions; overpayment rejection; concurrent-allocation protection; reversals are audited (no hard deletes on financial/academic records); duplicate-safe invoice generation with immutable line snapshots; online payments disabled by default via settings switch; Paystack browser callbacks not trusted — webhook signature validation + idempotency.
- Route param naming normalized: single consistent dynamic segment name (`[id]`-style) across route families — mixed names for the same URL position previously crashed the dev server.
- DB connection created lazily so `next build` doesn't require a live database.
- Password reset is admin-mediated (no email token store in schema); reset endpoints respond with honest guidance, no fake email links.
- Document access for parents verified through the parent–child guardian link (privacy fix).
- Job worker triggered via cron-style endpoint, not a long-running process.
- Full `docs/` set exists: API, AUTHENTICATION, AUTHORIZATION, DATABASE, FINANCIAL-WORKFLOWS, RESULTS-WORKFLOW, BACKGROUND-JOBS, WEBHOOKS, ENVIRONMENT.
- Verification done: full TypeScript check clean, production build succeeds. **No automated test suite exists or was run** (no test runner configured).

## Open questions & assumptions

- No test setup established yet — user's master prompt asks for one compatible with the stack; needs a runner + isolated test DB.
- R2, Brevo, Paystack integrations require env keys before those features work at runtime; optional integrations must not block the app when unconfigured.
- Env vars expected: DATABASE_URL, NEXT_PUBLIC_APP_URL, R2_*, BREVO_*, PAYSTACK_* keys, REDIS_URL, plus auth/session secrets; `.env.example` with placeholders only, never real credentials.
- Cached Redis provider in place; durable job store is real PostgreSQL-backed.