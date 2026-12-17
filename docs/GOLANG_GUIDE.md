# Reading Go as a JavaScript developer

|Concept|Where to look|What to notice|
|---|---|---|
|Module and package|backend/go.mod, main.go|The module identifies dependencies. Files declared package main share symbols and build one executable.|
|Variables and types|main.go, number|The short declaration n, err := introduces variables with inferred types. An int cannot silently become a string.|
|Structs|main.go, app|The fields bundle a pgx pool, configuration, signing key and wake channel. There is no constructor requirement.|
|Methods and receivers|http.go, routes|The receiver (a *app) attaches behavior to app. It plays a role similar to explicitly passing this.|
|Pointers|worker.go, process|A pointer reuses the application instance. Do not copy a used mutex or a pool.|
|Interfaces|main.go, migrate|pgx.Tx is satisfied by methods. http.Handler is satisfied by the Gin router. No explicit implements clause is required.|
|Dependency injection|worker_test.go|The test passes a database pool and a small channel into an app value. Production setup lives in main.|
|Errors|worker.go, safeCode|Errors are returned values. errors.As inspects a wrapped PostgreSQL error. Check errors before accessing results.|
|Defer|main.go, main|Cleanup runs when the surrounding function returns, in reverse order. This resembles finally.|
|Context|main.go, worker.go|Signals cancel the polling context. A shorter independent timeout protects a claimed payment while draining. A browser AbortSignal is a useful analogy.|
|Goroutines|worker.go, run|Each go invocation schedules a function. Unlike JavaScript promises, goroutines can execute simultaneously.|
|Channels|worker.go, notify|A buffered channel carries empty wake signals. The actual payload is a database row.|
|Select|worker.go, run|A select waits on cancellation, work or a timer. The default branch in notify avoids blocking an HTTP request when the channel fills.|
|Mutex|http.go, routes|The lock guards the rate counter map shared across HTTP handlers. It cannot coordinate other processes.|
|WaitGroup|worker.go, run|Add before launching, defer Done at exit, then Wait during shutdown. Promise.all also joins tasks but a WaitGroup does not collect results.|
|Transactions|http.go, create and 001.sql|pgx.BeginFunc commits on nil and rolls back on error. The reconciliation function executes inside a single database statement transaction.|
|Testing|main_test.go, worker_test.go|Use testing.T, httptest and an isolated database. The race detector checks accessed Go memory, not SQL accounting rules.|

## First exercise

Read notify without looking at process. Predict what happens if the buffer is full. Then follow the five-second poll and the worker’s inner loop. Explain why changing capacity affects wake signals but does not impose a maximum number of persisted jobs. Implement an explicit queue quota if that guarantee is required.

