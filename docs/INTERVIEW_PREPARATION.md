# SettleFlow interview practice

## Go fundamentals

**1. What makes the server executable?**

The main package defines main, the process entry point.

**2. What does := mean?**

It declares at least one new local variable and infers its type.

**3. Why pass an app pointer?**

Handlers share a pool, key and wake channel without copying the application.

**4. Where is an interface useful?**

http.Handler lets httptest call the router without opening a socket.

**5. What does defer guarantee?**

A deferred call runs on function return or panic unwinding, but abrupt process termination skips it.

**6. How do you identify an empty claim?**

pgx returns ErrNoRows. errors.Is distinguishes that from connection failure.

**7. Why use context?**

It passes cancellation and deadlines into operations that cooperate with them.

**8. What happens if cancel is never called?**

Associated timer resources may remain allocated until the deadline.

**9. How are migrations packaged?**

go:embed includes the SQL files in the server binary.

**10. How would you inject a different database?**

Construct the app with a separate pool, as the integration test does.

## HTTP and security

**11. Why return 202?**

The job has been accepted. Its financial outcome is still pending.

**12. How can a client check progress?**

Use the returned job URL with the same bearer token or refresh the snapshot.

**13. What causes a 409?**

Reusing a key or reference for a conflicting payment.

**14. What causes a 422?**

A syntactically understood request violates a business rule or a field constraint.

**15. How is workspace identity selected?**

The verified JWT subject carries the business UUID.

**16. Why validate the signing algorithm?**

The server accepts only the algorithm it is configured to verify.

**17. What does bcrypt protect?**

A database disclosure does not expose plaintext passwords. Guessing still requires a costly verification step.

**18. Does logout immediately invalidate stolen tokens?**

No. Local sign-out clears browser storage. A copied token remains usable until expiry unless the workspace expires first.

**19. Why distinguish readiness and liveness?**

A process can answer HTTP requests while its database is unavailable.

**20. What limits cross-origin access?**

The Go middleware compares the request origin with the configured UI origin. Authorization still requires a valid token.

## Workers and concurrency

**21. Why use fixed workers?**

The number of simultaneously processing consumers stays bounded.

**22. What is in the channel?**

Empty wake signals. Durable jobs remain in PostgreSQL.

**23. What happens when the channel fills?**

The default select branch drops redundant signals. Polling recovers work.

**24. Does this bound the database backlog?**

No. A separate admission limit is required for a hard backlog cap.

**25. Why use a WaitGroup?**

The service waits for worker goroutines to exit before closing the pool.

**26. Which state needs a mutex?**

The in-process rate counter map is shared by concurrent HTTP handlers.

**27. Can that mutex protect a multi-instance invoice?**

No. A database lock coordinates writers across instances.

**28. How does SKIP LOCKED help?**

A worker can claim another eligible job instead of waiting for a busy row.

**29. What is a lease token?**

A random identifier that authorizes one claim to finish a specific job.

**30. Can a worker finish after losing its lease?**

After a new claim replaces its token, the original reconciliation becomes a no-op.

## Ledger correctness

**31. Why use integer paise?**

Balances remain exact at the smallest supported monetary unit.

**32. What does 1800 mean in the tax field?**

It is 1,800 basis points, equivalent to 18 percent.

**33. Where is invoice tax rounded?**

PostgreSQL rounds each line after quantity and tax, then sums the lines.

**34. How is tenant consistency enforced?**

Composite foreign keys require parent and child business IDs to agree.

**35. Why is payment submission separate from a credit?**

A receipt can be queued or rejected after another worker changes the balance.

**36. Which lock stops overpayment?**

The reconciliation transaction locks the invoice with FOR UPDATE before reading its remaining balance.

**37. What if two jobs both fit the original balance?**

The second worker sees the first committed change and fails if the remaining balance is insufficient.

**38. Can overdue and partially paid both be true?**

Yes. The status view prioritizes overdue, while paid and remaining amounts still show the partial credit.

**39. Can a paid invoice be cancelled?**

The cancellation predicate requires zero paid and no nonfailed payment jobs.

**40. What makes the audit trail append-only?**

The API exposes insertion and reading only. Database administrators and demo cleanup can still remove rows.

## Recovery and performance

**41. What happens when a transaction fails mid-credit?**

The balance, completion and related audit inserts roll back together.

**42. What if acknowledgement of a commit is lost?**

A conditional retry sees the cleared lease if the commit succeeded. Replaying the same request returns its original job.

**43. How does a crash after claiming recover?**

After 30 seconds the expired processing row can be claimed with a new token.

**44. Which failures permit manual retry?**

The action requires a failed job with a transient error in the current business.

**45. What is exponential backoff here?**

The delay grows as two raised to the attempt number with a capped exponent.

**46. How do you verify duplicate prevention?**

Compare returned IDs, job counts and the invoice balance after concurrent replay.

**47. What does P95 mean?**

The 95th percentile describes the upper tail of observed completion durations.

**48. What did the measured benchmark include?**

Node consumers invoked claim and reconcile against local PostgreSQL. The Go HTTP service was outside the measurement.

**49. Why might more consumers stop helping?**

Lock contention, connection startup, storage and CPU can outweigh additional parallelism. Measure before attributing a bottleneck.

**50. What would you improve for large workspaces?**

Replace full snapshot polling with paginated endpoints, incremental events and indexed server aggregates.
