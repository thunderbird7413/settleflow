# Payment reconciliation measurements

These are local database measurements, using Node 22.12, pg 8.16.3, PostgreSQL 18.1 and Windows x64. Each run inserted a synthetic customer, a set of separate invoices and one ₹125 job per invoice in one transaction. A Node client then ran concurrent claim/reconcile loops, one per consumer. No HTTP or Go code ran in this benchmark. Each combination ran once. No warm-up was discarded. Variance, cold connections and scheduling are material for small samples.

|Consumers|Jobs|Batch insert ms|Drain ms|Jobs/s during drain|P95 receipt to completion ms|Failed|Retries|Incorrect balances|
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
1|100|121|156|643|267.1|0|0|0
1|500|314|745|671|1020.1|0|0|0
1|1000|1046|1319|758|2302.1|0|0|0
4|100|45|232|431|201.8|0|0|0
4|500|331|231|2165|551.7|0|0|0
4|1000|1187|335|2983|1504.9|0|0|0
8|100|45|195|514|83.4|0|0|0
8|500|363|172|2902|529.2|0|0|0
8|1000|697|243|4120|926.3|0|0|0
16|100|42|195|513|80.0|0|0|0
16|500|276|149|3349|418.2|0|0|0
16|1000|789|248|4040|1019.8|0|0|0

Throughput divides completed jobs by the unrounded drain duration. P95 includes batch construction because PostgreSQL now() timestamps the start of the transaction. Drain starts after the SQL batch commits. The eight-consumer run drained 1,000 jobs in about 243 ms, but inserting the batch took about 697 ms. Increasing concurrency to sixteen did not improve that run. A faster drain is no guarantee of faster HTTP acceptance.

## Reproduce the database experiment

Use a separate local PostgreSQL cluster on 127.0.0.1 port 55439 with role sf. Create a disposable database named sf_benchmark and apply backend/001.sql then backend/002.sql in order. Stop all other workers. Supply PGPASSWORD if required. In frontend, run `node tests/bench.cjs`. Only use an empty benchmark database. The script writes benchmarks/local.json and removes each run's synthetic workspace. The UI includes a frozen copy in frontend/src/measurements.json.

## HTTP benchmark pending

k6 and the Go toolchain were unavailable. No Go or API load figures have been inferred. For an isolated development Compose instance, set WORKERS to 1, 4, 8 and 16 in turn. Run `docker compose up -d --build --force-recreate backend` after each change. Use `k6 run -e N=100 -e MODE=shared benchmarks/load.js`. Repeat for 500 and 1000 and modes unique and duplicate. Each invocation registers a fresh test workspace on loopback. Use a disposable Compose project. Inspect accept_ms for HTTP response latency, observed_completion_ms for client-observed completion including polling, completed for success rate and the final ledger assertions for duplicate effects. Duplicate mode has one logical job regardless of request count. Do not count polling requests as settlements.

