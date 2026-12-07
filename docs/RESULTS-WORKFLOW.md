# Results and Report Card Workflow

## Lifecycle

1. **Setup** — grading configuration under `/api/v1/grading`: schemes with assessment components (weights must sum consistently), grade boundaries (min ≤ max, no overlaps), and behaviour traits (affective/psychomotor).
2. **Entry** — the class teacher opens a result sheet (`POST /api/v1/results/sheets` for class/subject/term). Only the authorized subject teacher for that class+subject may enter scores; scores are validated server-side against the assessment component maximum and grading scheme — client-calculated totals/grades are never trusted.
3. **Entry endpoints** — `GET/POST /results/sheets/:id/entries`, `PUT .../entries/bulk`, `PATCH .../entries/:entryId`, with sheet return-for-correction via `/submit` and `/return`.
4. **Submission** — the class teacher submits the class results (`POST /results/classes/:classId/submit` with the term). This creates/updates a `class_term_result_approvals` row.
5. **Approval** — a principal or authorized officer approves (`/results/approvals/:id/approve`), can return it, then locks/publishes (`/lock`). Locking makes results visible to parents/students.
6. **Corrections** — any unlock (`/results/approvals/:id/unlock`) is a privileged, audited action; teachers may also file unlock requests (`POST /reports/unlock-requests`) that an administrator approves or rejects with a recorded note.

## Report cards

- `GET /reports/students/:studentId/terms/:termId` returns the full report card: subject results, totals, averages, class average, position, grades, behaviour ratings and class-teacher/principal comments.
- Comments are written by the class teacher (`PUT /reports/classes/:classId/comments`).
- `GET /reports/classes/:classId` and `/export` produce print-friendly class-wide report data computed from the database.
- Results withholding for unpaid fees is **off by default**; if the school enables `holdResultsForFees` in settings, it is enforced only then.

## Promotions

- `POST /promotions/batches` creates a batch; `/calculate` averages the three term averages per student and compares with the threshold (default **45%**, configurable in school settings). **Fees never block promotion.**
- Flow: calculate → submit → approve → execute (creates a new enrollment in the next session using the configured `nextClassLevelId`; previous enrollments are never overwritten; decision and source-result snapshots are preserved) → cancel while still cancellable.
- A null next level does **not** auto-graduate; graduation/completion is an explicit workflow. The principal may override any decision with a recorded reason (`POST /promotions/decisions/:id/override`), audited.
