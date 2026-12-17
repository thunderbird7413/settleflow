# Trace one payment

1. Open frontend/src/forms.tsx and find Editor. A form converts a rupee string into integer paise with toPaise in data.ts. A UUID generated once per form remains stable on retry. Replay duplicate sends the original key and reference.
2. Follow write in frontend/src/main.tsx. The request helper adds a bearer token and sends JSON. HTTP 202 returns an id and a status URL. The UI refreshes the workspace snapshot while pending jobs exist.
3. In backend/http.go, routes verifies HS256 and extracts the subject. write reads the key, passes the signed workspace and body to change_record and maps conflicts to 409. A job status read must include that same workspace.
4. In backend/002.sql, change_record checks expiry and limits. In 001.sql, submit looks up the idempotency key and reference. An identical request returns the old job. A changed amount returns a conflict and writes a duplicate audit entry.
5. In backend/worker.go, notify attempts a nonblocking send. run owns worker lifetimes. process claims one job, then passes its ID and lease to reconcile. It returns true to continue draining or false when no row is ready.
6. In 001.sql, reconcile updates a locked invoice, status and events within a single statement transaction. reschedule uses a matching lease to record a retry. snapshot in 002.sql returns the updated records and measured completion latencies.

## API map

|Method and path|Purpose|
|---|---|
|GET /health, /ready, /docs|Liveness, database readiness, OpenAPI JSON|
|POST /demo, /login, /register|Issue a bearer token|
|GET /api/state|Tenant snapshot and metrics|
|POST /api/customers, /api/edit, /api/archive|Customer mutations|
|POST /api/invoices, /api/issue, /api/cancel|Create, finalize and cancel|
|POST /api/payments|Submit a receipt with invoice, amount, method, ref and key|
|GET /api/jobs/{id}|Observe one job|
|POST /api/retry|Retry an eligible failed payment by id|
|POST /api/unmatched, /api/match|Hold a receipt without crediting an invoice, then assign it atomically|
|POST /api/batch|Submit synthetic jobs for the showcase|

Use the generated request examples in backend/openapi.json. Never use a real payment reference for demonstration.

Migration 003.sql wraps change_record and snapshot to include unassigned receipts. The matching transaction takes the amount and method from the saved intake record. The client supplies only its ID and the selected invoice. The receipt is removed when submission succeeds.

