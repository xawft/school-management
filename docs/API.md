# School Management System — REST API v1

Base URL: `/api/v1`. All responses use the shared envelope:

```json
{ "success": true, "message": "...", "data": {}, "meta": null }
```

Errors return `success: false` with a `message` and `error.code`. Authentication is via short-lived access tokens (Bearer) with rotating refresh-token cookies; see `AUTHENTICATION.md`. Permission requirements are listed in `AUTHORIZATION.md`. Unless noted, all endpoints require authentication.

Paginated list endpoints accept `page`, `limit` (bounded) and resource-specific filters, and return `meta` with pagination info.

## Auth
- `POST /auth/login` — public. Body: identifier + password. Returns access token, user, roles; sets refresh cookie. Records login attempts; locks accounts after repeated failures.
- `POST /auth/logout` — revokes the current session.
- `POST /auth/refresh` — cookie auth. Rotates the refresh token (reuse detection revokes the family).
- `GET /auth/me` — current user, roles, permissions.
- `GET /auth/sessions` · `DELETE /auth/sessions/:sessionId` — list/revoke sessions.
- `POST /auth/change-password` — body: currentPassword, newPassword.
- `POST /auth/forgot-password` — public. Parent recovery request; identical response whether or not the account exists.
- `GET /auth/password-requests` · `POST /auth/password-requests/:id` — admin review; approval issues a one-time temporary password and revokes existing sessions.
- `POST /auth/reset-password`, `POST /auth/verify-reset-token` — explicit errors: no self-service reset links/tokens exist.
- `POST /auth/switch-role` — switch active role among assigned roles.

## Users, roles, permissions
- `GET /users` · `GET/PATCH /users/:id` · `PATCH /users/:id/status` — account management.
- `GET /users/:id/roles` · `PUT /users/:id/roles` · `DELETE /users/:id/roles/:roleId` — role assignment (rank-checked).
- `GET /roles` · `POST /roles` · `GET/PATCH/DELETE /roles/:id` · `PUT /roles/:id/permissions` — role management (principal-level).
- `GET /permissions` — list permission catalogue.

## Staff
- `GET/POST /staff` · `GET/PATCH /staff/:id` · `PATCH /staff/:id/status` — staff records, status workflow.
- `GET /staff/:id/profile` · `/assignments` · `/roles` · `PUT /staff/:id/roles` · `/teaching-assignments` — profile, assignments, roles.
- Staff designations are informational; access is via roles/permissions only.

## Parents and guardians
- `GET/POST /parents` · `GET/PATCH /parents/:id` · `GET /parents/:id/children` — parent records; parents see only linked children.
- `GET/POST /students/:studentId/guardians` · `PATCH/DELETE /students/:studentId/guardians/:guardianId` — guardian links; at most one primary guardian (DB-enforced).

## Students and documents
- `GET/POST /students` · `GET/PATCH /students/:id` · `PATCH /students/:id/status`.
- Sub-resources: `/profile`, `/guardians`, `/enrollments`, `/academic-history`, `/attendance`, `/results`, `/documents`, `/financial-history` (permission-scoped).
- `POST /students/:studentId/documents` (multipart upload), `GET /students/:studentId/documents`.
- `GET /documents/:id` · `GET /documents/:id/download` (short-lived signed URL, access audited) · `DELETE /documents/:id`.
- `POST /uploads/presign` — validates size (≤10 MB) and MIME (PDF/JPEG/PNG/WebP) before upload.

## Academic sessions, terms, class levels, classes, departments, subjects
- `GET/POST /academic-sessions` · `GET/PATCH /academic-sessions/:id` · `/activate` · `/close` · `GET /academic-sessions/:id/terms`.
- `GET/POST /terms` · `GET/PATCH /terms/:id` · `/activate` · `/close` — lifecycle-validated; histories preserved.
- `GET/POST /class-levels` · `GET/PATCH /class-levels/:id` · `GET/PUT /class-levels/:id/subjects` · `PATCH /class-levels/:id/next-level` — grade definitions and progression.
- `GET/POST /classes` · `GET/PATCH /classes/:id` · `/students` · `/teachers` (+ `POST`, `PATCH/DELETE /teachers/:assignmentId`) · `/subject-teachers` (+ CRUD) · `/lesson-notes` · `GET /classes/:id/attendance`.
- `GET/POST /departments` · `GET/PATCH/DELETE /departments/:id`.
- `GET/POST /subjects` · `GET/PATCH/DELETE /subjects/:id` · `GET /subjects/:id/lesson-notes`.

## Enrollments
- `GET/POST /enrollments` · `GET/PATCH /enrollments/:id` — one per student/session.
- `/place` · `/change-class` (updates current enrollment, appends to `enrollment_class_history`) · `/withdraw` · `/complete` · `GET /enrollments/:id/class-history` · `GET/PUT /enrollments/:id/subjects` (per session, not per term).

## Attendance
- `GET /attendance` — filtered, paginated list.
- `POST /attendance/sessions` · `GET /attendance/sessions/:id` (with `?include=entries`) · `POST .../submit` · `POST .../lock` (authorized correction reopens a submitted register).
- `GET/POST /attendance/sessions/:id/entries` · `PUT .../entries/bulk` — entries validated against enrollments in that class; duplicates prevented.
- `GET /attendance/classes/:id` · `GET /attendance/classes/:id/summary` · `GET /attendance/students/:id` · `GET /attendance/students/:id/summary`.

## Lesson notes
- `GET/POST /lesson-notes` · `GET/PATCH /lesson-notes/:id` · `POST .../finalize` · `POST .../return` — draft/final transitions; teachers manage only notes within their assignments.

## Grading configuration
- `GET/POST /grading/schemes` · `GET/PATCH /grading/schemes/:id`.
- `GET/POST /grading/schemes/:id/components` · `PATCH/DELETE /grading/components/:id` — weights validated.
- `GET/POST /grading/schemes/:id/boundaries` · `PATCH/DELETE /grading/boundaries/:id` — min ≤ max, no overlaps.
- `GET/POST /grading/behaviour-traits` · `PATCH /grading/behaviour-traits/:id`.

## Results and approvals
- `GET /results` · `POST /results/sheets` · `GET /results/sheets/:id`.
- `GET/POST /results/sheets/:id/entries` · `PUT .../entries/bulk` · `PATCH .../entries/:entryId` — subject-teacher-only; scores validated against component maxima.
- `POST /results/sheets/:id/submit` · `/return` — class-teacher submission workflow.
- `GET /results/students/:studentId` (optional `?termId`) · `GET /results/students/:studentId/terms/:termId` (results + report) · `GET /results/classes/:classId?termId=` · `GET /results/classes/:classId/summary` · `POST /results/classes/:classId/submit`.
- `GET /results/approvals` · `POST /results/approvals/:id/approve|return|lock|unlock` — approval + publication/locking; unlock is privileged and audited.

## Reports
- `GET /reports/students/:studentId?termId=` · `GET /reports/students/:studentId/terms/:termId` · `GET /reports/classes/:classId` · `GET /reports/classes/:classId/export` · `PUT /reports/classes/:classId/comments` (class teacher).
- `GET/POST /reports/unlock-requests` · `POST /reports/unlock-requests/:id/approve|reject`.

## Fees
- `GET/POST /fees/items` · `GET/PATCH/DELETE /fees/items/:id`.
- `GET/POST /fees/structures` · `GET/PATCH /fees/structures/:id` · `POST .../items` · `PATCH/DELETE .../items/:itemId` · `POST .../publish` · `POST .../archive` — published/archived structures immutable.
- `GET /fees/students/:studentId` · `/available-options` · `GET/POST /fees/students/:studentId/selections` · `PATCH .../selections/:selectionId` — required fees auto-included; optional fees charged only when selected; charged optional fees cannot be silently cancelled.

## Invoices
- `POST /invoices/generate` · `POST /invoices/generate/class` — duplicate-safe, snapshot lines, batch-tracked.
- `GET /invoices` · `GET /invoices/:id` · `GET /invoices/:id/lines` · `GET /invoices/:id/receipt`.
- `GET /invoices/generation-batches` · `GET /invoices/generation-batches/:id` (with items) · `POST .../retry`.
- `GET /invoices/students/:studentId` · `/summary` · `/history` — balances aggregate across all sessions; no arrears copying.

## Payments
- `GET/POST /payments` · `GET /payments/:id` · `GET /payments/:id/allocations` · `GET /payments/:id/receipt`.
- `POST /payments/:id/allocate` — allocations must equal the confirmed amount; overpayment rejected; transactional with deterministic locking.
- `POST /payments/:id/reverse` · `GET /payments/:id/reversals` — audited reversals, never deletes.
- `GET /payments/students/:studentId` · `/history` · `/balance` — permission-scoped (class teachers read-only for assigned classes).
- `POST /payments/paystack/initialize` — refuses when online payments are disabled; `GET /payments/paystack/verify/:reference` — server-side verification.

## Webhooks
- `POST /webhooks/paystack` — public; HMAC-SHA512 over raw body; idempotent; see `WEBHOOKS.md`.

## Expenses
- `GET/POST /expenses` · `GET/PATCH /expenses/:id` · `POST .../submit|approve|reject|mark-paid` — principal approval; self-approval rejected; full actor trail.
- `GET/POST /expense-categories` · `PATCH /expense-categories/:id`.

## Promotions
- `GET /promotions` · `POST /promotions/batches` · `GET /promotions/batches/:id` · `POST .../calculate|submit|approve|execute|cancel` · `GET /promotions/batches/:id/decisions` · `POST /promotions/decisions/:id/override` (reason required).

## Communications and notifications
- `GET/POST /communications` · `GET/PATCH /communications/:id` · `POST .../send|schedule|cancel` · `GET /communications/:id/recipients` — targets individual/class/all guardians; in-app notifications independent of email.
- `GET /notifications` · `GET /notifications/unread-count` · `PATCH|POST /notifications/:id/read` · `POST /notifications/read-all` · `DELETE /notifications/:id` — strictly own notifications.

## Calendar
- `GET/POST /calendar` (filters: `eventType`, `from`, `to`) · `GET/PATCH/DELETE /calendar/:id` · `GET /calendar/upcoming`.

## School settings
- `GET/PATCH /school-settings` — public-facing identity subset returned; management permission-gated.
- `GET/PATCH /school-settings/payment-details` — bank details + WhatsApp number (parents read; authorized users write).
- `PATCH /school-settings/online-payments` — `{ enabled: boolean }`, audited.

## Dashboards
- `GET /dashboard/staff|principal|vice-principal|bursar|teacher|parent|student` — role-appropriate server-computed summaries (counts, current session/term, invoice status breakdown, assigned classes, children/profile, unread counts).

## Jobs
- `POST /jobs/tick?maxTicks=10` — `jobs.manage` permission; claims and processes queued jobs. Intended for scheduled invocation; see `BACKGROUND-JOBS.md`.
