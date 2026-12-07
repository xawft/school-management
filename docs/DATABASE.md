# Database

## Source of truth

`db/schema.ts` is the authoritative V2.3 Drizzle schema: identity/access (`users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `auth_sessions`, `password_requests`, `login_attempts`, `audit_log`), school configuration (`school_settings`, `counters`, `departments`), people (`staff`, `parents`, `students`, `student_guardians`, `student_documents`), academics (sessions, terms, class levels, subjects, classes, assignments, enrollments, history, student subjects), results (grading schemes/components/boundaries, sheets, entries, summaries, reports, approvals, unlock requests), attendance, finance (fee items/structures, selections, invoices/lines, payments, allocations, reversals, expenses, webhook events, generation batches), promotion, calendar, communications/notifications, email outbox (`email_batches`, `email_outbox`, `email_quota`) and `jobs`.

## Conventions

- **Money is integer kobo** everywhere in storage and API responses; convert to naira only for display.
- UUID primary keys; timestamp columns with timezone; `created_at`/`updated_at` on every table.
- History is preserved: class movements append to `enrollment_class_history`; financial records use status changes and audited reversals, never hard deletes (only calendar events and documents, which carry no financial history, are deleted — document deletion is audited and removes the R2 object).
- Multi-table workflows (payments + allocations, promotion execution, password approval, invoice generation) run inside database transactions with deterministic row-lock ordering for financial updates.
- Database constraints are the final duplicate protection: unique `(enrollment_id, term_id)` on invoices, unique enrollment per student/session, single primary guardian, one default role per user.

## Migrations — applied status

Three migrations exist under `supabase/migrations/` and **were applied to the Supabase database** via the Supabase tooling during development:

1. `20261130080942_school_schema_tables_enums.sql` — all tables and enums.
2. `20261130081402_school_schema_fks_indexes.sql` — foreign keys and indexes.
3. `20261201072010_seed_rbac_and_settings.sql` — system roles, permissions, role/permission defaults, and the `school_settings` singleton row.

`db/migrations/0000_mute_layla_miller.sql` is the Drizzle-generated snapshot used by `drizzle-kit` locally; the live schema was established by the Supabase migrations above.

## Connection

`db/index.ts` creates a lazy `postgres` client (pooled, `prepare: false`) from `SUPABASE_DB_URL` or `DATABASE_URL`. The client is constructed on first query, not at module import, so builds succeed without a live database. All access goes through Drizzle with parameterized queries — no string-concatenated SQL.
