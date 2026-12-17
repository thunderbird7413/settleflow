# System design

## Request path

```mermaid
flowchart TD
 UI[React dashboard] --> API[Gin HTTP service]
 API --> Auth[JWT workspace identity]
 Auth --> DB[(PostgreSQL)]
 API --> Wake[Buffered wake channel]
 Wake --> Pool[Bounded Go workers]
 Pool -->|Claim available rows| DB
 Pool -->|Commit invoice and audit| DB
 Timer[Periodic recovery poll] --> Wake
 DB -->|Workspace snapshot| UI
```

The Windows fallback replaces the Go HTTP process and wake channel with a loopback Node service and four polling consumers. SQL is shared. No application process owns a ledger entry exclusively in memory.

## Data relationships

```mermaid
erDiagram
 BUSINESSES ||--o| USERS : authenticates
 BUSINESSES ||--o{ CUSTOMERS : owns
 CUSTOMERS ||--o{ INVOICES : receives
 INVOICES ||--|{ INVOICE_ITEMS : contains
 INVOICES ||--o{ PAYMENTS : accepts
 PAYMENTS ||--|| PAYMENT_JOBS : schedules
 BUSINESSES ||--o{ AUDIT_LOGS : records
 BUSINESSES ||--o{ UNMATCHED : holds
```

The business UUID in the signed token determines scope. An anonymous workspace has an expiration and no user. Composite foreign keys prevent linking an invoice to another business's customer or a payment to its invoice. API queries filter by business. This is application authorization, with no database row-level security policy. The application role can read all rows, so its credentials must stay server-side.

## Worked example

A quantity of two at 10,000 paise with 1,800 basis points tax gives 23,600 paise. Each line is rounded to a whole paise before summing. Submitting two 15,000-paise jobs before processing may accept both. The first successful worker updates the balance. The second observes only 8,600 remaining under FOR UPDATE and records a permanent failure. The invoice cannot exceed its total.

## Failure boundaries

1. A submission transaction validates the workspace, invoice and amount and writes the immutable request, durable job and audit event. Duplicate keys serialize with transaction-scoped advisory locks. The workspace mutation lock also serializes submissions within a business.
2. Workers use SKIP LOCKED to claim different ready rows. The claim commits a fresh lease UUID, attempt count and expiration. A lost wakeup is covered by polling.
3. The next transaction verifies the lease under a job lock and locks the invoice. Credit, settlement timestamp, event and completion commit together. A stale lease returns without a credit. This is at-least-once processing with a guarded financial effect.
4. Database execution errors schedule increasing delays up to the configured attempt limit. An unknown commit result is safe to recheck because the lease is invalidated on success. A database outage can prevent rescheduling, so expired claims remain reclaimable. Repeated process crashes are not bounded by the normal retry budget.
5. Shutdown cancels polling. A claimed job receives an independent seven-second deadline. Database retry bookkeeping gets another three seconds. The process waits for workers before closing the pool.

The API accepts JSON up to 64 KiB. The Go service limits traffic per process, validates token algorithm and expiry, uses bcrypt and parameterized SQL, and requires verified TLS outside development. Configure the exact UI origin. Cleanup cascades deletes only for expired demo businesses. Synthetic high-volume commands are development-only.

