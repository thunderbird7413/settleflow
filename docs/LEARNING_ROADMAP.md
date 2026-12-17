# Three days to explain SettleFlow

## Day 1 · From Node to Go

- 45 min. Open an interactive demo and record a partial payment. Save its original reference and job ID. Replay it.
- 60 min. Read GOLANG_GUIDE.md and annotate main.go. Identify the lifetime of the pool, the signal context and the HTTP server.
- 75 min. Trace registration, bcrypt verification, JWT subject and workspace lookup through http.go. Write a standalone handler that rejects missing authorization using httptest, without AI.
- 45 min. Explain the schema from memory and calculate a two-line invoice with fractional tax rounding.

Checkpoint. Give a 90-second explanation of why a caller cannot choose another workspace by changing a JSON field.

## Day 2 · Concurrent processing

- 60 min. Draw the boundaries between submission, claim and reconciliation. Read 001.sql in that order.
- 75 min. Independently build four goroutines consuming a bounded channel. Add cancellation and WaitGroup shutdown. Experiment with a full channel.
- 60 min. On a disposable database, follow check.sql through a rolled-back transaction and a stale token. Explain the role of each lock.
- 45 min. Predict the result of two ₹800 requests against a ₹1,000 invoice before reading worker_test.go.

Checkpoint. Explain a crash before claim, after claim and after commit. Avoid claiming exactly-once execution.

## Day 3 · Evidence and interview practice

- 45 min. Rebuild the UI and run the browser test. Inspect the CSV preview and failure paths.
- 60 min. Read BENCHMARKS.md. Compute drain throughput independently. Explain why a 202 rate differs from completed payments per second.
- 60 min. Independently implement an idempotency test with a changed amount and a simultaneous replay. Check both audit history and the final invoice balance.
- 60 min. Record a three-minute demo and answer ten randomly chosen questions. Identify the tested runtime clearly. With Go installed, run the race detector and k6 before quoting Go measurements.

Checkpoint. State one proven result, one known limitation and one improvement you could measure.

