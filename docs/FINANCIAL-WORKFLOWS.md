# Financial Workflows

All amounts are integer kobo. Financial truth lives only in PostgreSQL — never in cache.

## Fee structures

- A structure targets one class level, session and term, and contains itemized fees. Items are **required** (auto-included) or **optional** (charged only after explicit parent selection).
- Lifecycle: `DRAFT → PUBLISHED → ARCHIVED`. Published and archived structures are **immutable** — changes require a new revision. Endpoints: `/api/v1/fees/structures` (CRUD), `/publish`, `/archive`, `/structures/:id/items`.
- Optional selections live in `student_fee_selections` (`SELECTED → CHARGED`; a charged optional fee can never be silently cancelled). Endpoints under `/api/v1/fees/students/:studentId/selections` and `/available-options`.

## Invoices

- `POST /api/v1/invoices/generate` (one enrollment) and `/generate/class` create batch-tracked generation. Eligible enrollments come from the structure's session/term/class level; required items and charged optional items are snapshotted into immutable invoice lines.
- Duplicate-safe: the unique `(enrollment_id, term_id)` constraint is the final guard; batch items record `CREATED` / `SKIPPED_EXISTING` / `FAILED`, and `/generation-batches/:id/retry` re-runs failures (covers newly admitted students).
- **No arrears copying**: an unpaid invoice stays attached to its original enrollment/term. Outstanding balance = sum of outstanding invoices across the student's whole history.
- Corrections are signed `ADJUSTMENT` lines with a reason — historical lines are never edited or deleted.
- Endpoints: invoice detail, `/lines`, `/receipt`, per-student invoices, `/summary`, `/history`.

## Payments

Methods: `CASH` (bursar records after receiving cash), `BANK_TRANSFER` (parent clicks "I have paid" → sees bank details → opens WhatsApp with a prefilled message → attaches the receipt manually in WhatsApp; **this never marks an invoice paid** — the bursar verifies the bank receipt and records the payment), and `PAYSTACK` (optional, disabled by default in `school_settings.allow_online_payments`).

Key rules enforced in services/transactions:

- A payment is separate from invoices; `payment_allocations` map it to invoices. Allocation totals must equal the confirmed amount; overpayment is rejected.
- Allocation locks the payment and affected invoice rows in deterministic (id-ordered) fashion inside one transaction and recalculates balances there, preventing concurrent over-allocation.
- Mistakes use the audited reversal workflow (`/payments/:id/reverse`, with reversal allocations) — successful payments are never deleted. Reversals cannot exceed the original payment/allocation.

## Paystack online payments

- `POST /api/v1/payments/paystack/initialize` first checks `allowOnlinePayments`; when disabled it rejects new initiations while cash/bank transfer keep working, and **existing pending Paystack transactions remain verifiable**.
- Amounts are kobo; transactions are initialized server-side and verified server-side (`/payments/paystack/verify/:reference`). Browser callbacks are never trusted as proof of payment.
- The webhook (`POST /api/v1/webhooks/paystack`) verifies the HMAC-SHA512 signature over the exact raw body, persists the event, is idempotent, independently re-verifies with Paystack, compares reference/amount/currency/status with the pending transaction, and posts payment + allocations in a transaction. See `WEBHOOKS.md`.

## Expenses

`DRAFT → SUBMITTED → APPROVED/REJECTED → PAID`, with principal-level approval, **self-approval always rejected**, and creator/submitter/approver/rejecter/payer recorded. Corrections after approval/paid follow an audited workflow. Categories are managed under `/api/v1/expense-categories`.

## Financial visibility

- Class teachers: read-only finances for students in their currently assigned classes (`students.finances.read_assigned_class`).
- Principal/vice principal/bursar/admins: per-permission (`students.finances.read_all`, `payments.manage`, etc.); the bursar manages payments end-to-end.
- The shared financial-summary service powers the student profile, parent portal, staff views and bursar dashboard. Debts survive promotion — history spans all sessions, enrollments, invoices, payments, allocations and reversals.
