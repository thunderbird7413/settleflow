# SettleFlow

[Try SettleFlow](https://settleflow-4u0w.onrender.com/) · [API documentation](https://settleflow-api-h6tj.onrender.com/docs) · [Readiness](https://settleflow-api-h6tj.onrender.com/ready)

Select **Try Interactive Demo** for a private two-hour workspace. Open **Engineering Showcase** to queue five payments, then inspect **Worker Monitor** and **Audit Logs**.

Render serves the React site and runs a Dockerized Go API with four workers. Neon PostgreSQL stores invoices and jobs. The free API can sleep after 15 minutes of inactivity. Allow about a minute for startup. Pending jobs resume when the service wakes.

SettleFlow is an invoice and payment reconciliation application. Record simulated INR receipts, follow the worker queue and explain why a replay cannot credit an invoice twice. No money moves. Use fictional data only.

![SettleFlow dashboard in local Chrome](docs/overview.png)

## Open the prepared Windows workspace

Double-click **Start-SettleFlow.cmd**. Keep the command window open. The UI is at [127.0.0.1:5173](http://127.0.0.1:5173) and [OpenAPI JSON](http://127.0.0.1:5173/docs) is served on the same origin. Ctrl+C stops the process. Running `node start-local.cjs --check` starts the database, checks the local login and shuts down.

The Windows shortcut uses the **local Node runner** with four asynchronous consumers because this machine has no Go compiler. It uses the same PostgreSQL ledger functions and the built React app. It cannot validate Go concurrency. The local database belongs to this checkout and lives under .local/runtime. Its random database password stays in the ignored runtime directory. Never publish that directory. It does not use the default system cluster. Port 55439 must be free.

Select **Try Interactive Demo** for a new two-hour workspace. To preserve your changes, sign in with the development-only account `demo@settleflow.local` and password `Demo@12345`, or register a separate business. Each anonymous demo starts with 25 synthetic customers, 100 invoices and 168 payment records. Sign out and start another demo to reset without overwriting an existing account.

For another Windows checkout, use Node 22.12+ and PostgreSQL 18. Set PG_BIN to the PostgreSQL bin folder if installed elsewhere. From frontend, run `npm install` and `npm run build` before launching. The prepared machine already has a local build and cached packages.

## Go service with Docker

From this directory run `docker compose up --build`. The application is at [localhost:5173](http://localhost:5173), the Go API at [localhost:8080/health](http://localhost:8080/health) and the [OpenAPI contract](http://localhost:8080/docs) describes request bodies. The Go backend and Windows runner use separate data stores. Stop one before starting the other. Compose starts a private PostgreSQL 17 service, builds the Go server and serves React through nginx. The ledger volume survives `docker compose down`. Local tokens rotate on restart. Sign in again to retrieve saved invoices.

## Go service without Docker

1. Install Go 1.26, Node 22.12+ and PostgreSQL 17+. Create a dedicated empty database and a role allowed to create tables and functions.
2. Set DATABASE_URL to its connection string, MODE to development, ORIGIN to http://127.0.0.1:5173, and JWT_SECRET to at least 32 random bytes. For a loopback database only, sslmode=disable is acceptable in development. Set DEMO_PASSWORD if you want the persistent demo account.
3. In backend run `go mod tidy`, then `go run .`. Versioned SQL runs before the socket opens. In frontend run `npm install` and `npm run dev -- --host 127.0.0.1`. Vite proxies to port 8080.
4. WORKERS defaults to 4, CAPACITY to 32, ATTEMPTS to 4. The Go service accepts PORT. Development-only batches run up to 1,000 payments. The runtime denies large public batches and restricts the five-payment test to demo accounts outside development.

## Two-minute demonstration

1. Create a customer and an invoice for ₹1,000 with 18% tax. Use Print / Save PDF to open the browser print dialog.
2. Record ₹180 with a unique reference. Check the ₹1,000 balance, then open the payment and replay it. Show the duplicate in Audit Logs.
3. Use the Payments CSV template to pay the remaining ₹1,000. The import reports accepted jobs separately from final job outcomes.
4. Open Engineering Showcase and run five payments. Explain how a transaction locks the invoice. Inspect the actual worker assignments and timings, then open Analytics and export monthly totals.

## Components

React, TypeScript, Vite, TanStack Query, React Hook Form, Zod, Papa Parse, Recharts, Lucide, Framer Motion, Tailwind utilities and custom CSS. The primary backend uses Go, Gin, pgx, bcrypt, JWT and PostgreSQL. UI components are custom. Tables paginate client-side. Monitoring polls the workspace snapshot.

- [Architecture and ER diagram](docs/ARCHITECTURE.md)
- [API schema](backend/openapi.json) and [payment walkthrough](docs/CODE_WALKTHROUGH.md)
- [Go guide](docs/GOLANG_GUIDE.md), [three days of exercises](docs/LEARNING_ROADMAP.md) and [50 interview questions](docs/INTERVIEW_PREPARATION.md)
- [Benchmark methodology and results](docs/BENCHMARKS.md)
- [Landing](docs/landing.png) · [Mobile](docs/mobile.png) · [Workers](docs/workers.png)

## Test and verification

Use a disposable database. **Never run the job-claim tests against user workspaces.** The SQL checks assume no other eligible jobs. Set TEST_DATABASE_URL to an empty test database. From backend run `go mod tidy`, `go test ./...`, `go test -race ./...` and `go vet ./...`. From frontend run `npm run build`, start the stack, then run `npm test` and `node tests/browser.cjs` with Chrome installed. BASE_URL defaults to http://127.0.0.1:5173. Browser tests create synthetic workspaces and refresh screenshots. Running against Compose through nginx requires a development origin listed above.

The local verification used PostgreSQL 18.1, Node 22.12 and Chrome 159. TypeScript checking, Vite build, Compose configuration validation, SQL assertions, three HTTP integration suites, the browser walkthrough and a restart experiment passed. The restart test uses a separate sf_benchmark database initialized with migrations. Run `node tests/recovery.cjs` with no other consumers.

[GitHub Actions](https://github.com/thunderbird7413/settleflow/actions/runs/50132029328) passed Go tests, race detection, vet, frontend build and integration checks. The public demo also passed a manual payment check. A ₹180 receipt on a ₹1,180 invoice left ₹1,000 due. Replaying it left the balance unchanged. A second receipt settled the remaining ₹1,000. The database benchmarks below are local measurements. No production load test was run.

## Limitations

- For development and synthetic records. No bank integration, tax compliance certification, refunds, role delegation or payment gateway.
- Sessions use sessionStorage. Sign-out clears the browser token. There is no server token revocation list. The Node runner binds only to loopback and must never be deployed.
- UI activity uses the latest 500 events. Totals and status filters use a workspace snapshot. Large workspaces need server pagination. An invoice issued before a selected period can receive a payment within it. The chart groups outstanding amounts by issue month, not historical month-end balances.
- CSV uploads are validated in the browser and submitted row by row. A partially accepted file is not rolled back. Blank invoice fields create unmatched receipts that can be assigned in Reconciliation. Unknown or unauthorized invoice numbers are rejected. Job retries use the original payment. A manual retry resets its attempt counter.
- Failed or sleeping services delay background processing. A 30-second expired claim becomes eligible on the next poll. Test the Go service and review dependencies before exposing this app to the internet. No lockfile was produced from the offline package cache.

## Resume wording

Built an invoice reconciliation application with a React dashboard, Go worker implementation and PostgreSQL ledger. Verified duplicate handling with 12 simultaneous submissions and checked 6,400 synthetic payments across 12 local database benchmark runs using a Node harness.


