# Paystack Webhook

`POST /api/v1/webhooks/paystack` — public (no auth), called by Paystack.

## Processing pipeline (in `services/finance/paystack.service.ts`)

1. **Raw body** — the route reads the exact raw request text (`await request.text()`) and the `x-paystack-signature` header. It performs no JSON parsing before verification.
2. **Signature verification** — `PaystackProvider.verifyWebhookSignature` recomputes HMAC-SHA512 over the raw body with the secret key and compares in constant time; the signature must be a 128-char hex digest.
3. **Event validation** — only known charge events (`charge.success` and related) are processed; others are acknowledged and recorded but ignored.
4. **Persistence** — every event is stored in `webhook_events` keyed by Paystack event id/reference; **repeated deliveries are idempotent** — a replay returns the original outcome without double-posting.
5. **Independent verification** — even on a valid signature, the service calls Paystack's verify endpoint server-side and compares reference, amount (kobo), currency and status against the pending transaction record before posting anything.
6. **Posting** — a successful verified payment is posted and allocated to invoices inside one database transaction using the same allocation-integrity rules as manual payments (no overpayment, deterministic locking, balances recalculated in-transaction).
7. **Responses** — verified and posted → `200` with `accepted: true`; signature failure, unknown reference, amount mismatch or failed charge → HTTP `400` with `accepted: false` ("Event rejected"); duplicate replay of an already-processed event → `200`.

The webhook route itself contains no business logic — verification, comparison and posting all live in the payment webhook service.

## Related endpoints (authenticated)

- `POST /api/v1/payments/paystack/initialize` — refuses new transactions when online payments are disabled in school settings.
- `GET /api/v1/payments/paystack/verify/:reference` — server-side verification of a transaction; browser callbacks are never trusted.
