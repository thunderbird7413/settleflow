# SettleFlow

SettleFlow reconciles invoice payments in Indian rupees. Teams can record partial payments, match unassigned receipts and trace each balance change to a payment reference and an audit event.

[Live application](https://settleflow-4u0w.onrender.com/) · [OpenAPI specification](https://settleflow-api-h6tj.onrender.com/docs) · [System design](docs/ARCHITECTURE.md) · [CI](https://github.com/thunderbird7413/settleflow/actions)

![SettleFlow dashboard showing invoice balances and collections](docs/overview.png)

## Interactive demo

Select **Try Interactive Demo** to open an isolated workspace for two hours. Each workspace starts with 25 customers, 100 invoices and 168 payment records. Use fictional data only. SettleFlow simulates receipts and does not transfer funds.

| Action | Expected result |
| --- | --- |
| Create a customer and issue an INR 1,000 invoice with 18% tax | The invoice shows INR 1,180 due. |
| Record INR 180 with a new reference | After processing, the invoice shows INR 1,000 due. |
| Select **Replay duplicate** in **Payments** | The balance stays at INR 1,000. **Audit Logs** records the replay. |
| Record INR 1,000 with a different reference | The invoice becomes paid and the balance reaches zero. |

To inspect concurrent processing, open **Engineering Showcase** and select **Run 5 payments**. **Worker Monitor** shows the assigned workers, attempts and outcomes. Public batches are limited to demo workspaces.

[Landing page](docs/landing.png) · [Worker monitor](docs/workers.png) · [Mobile dashboard](docs/mobile.png)

## Payment processing

The Go API accepts a payment before a worker applies it. Use the job status to determine the final outcome.

1. **Submit.** The API validates the workspace and records the payment, job and audit event in one transaction. A repeated key cannot create a second credit.
2. **Claim.** A buffered channel wakes a bounded pool of goroutines. Workers claim available rows with `FOR UPDATE SKIP LOCKED` and receive a time-limited lease.
3. **Reconcile.** The worker verifies its lease, locks the invoice and checks the current balance. The credit, audit event and job completion commit together. A payment that exceeds the remaining balance fails.
4. **Recover.** Workers poll for missed notifications and expired leases. A job abandoned after a crash becomes eligible again after its 30-second lease expires. Transient database errors trigger retries with increasing delays.

The database holds the queue. A job can run more than once, but a stale worker cannot apply a second credit.

[Architecture and entity relationships](docs/ARCHITECTURE.md) · [Payment code walkthrough](docs/CODE_WALKTHROUGH.md)

## Local installation

### Docker Compose

Install Docker with Compose v2. From the repository root, run

```sh
docker compose up --build
```

Open the [local application](http://127.0.0.1:5173) and check [API readiness](http://127.0.0.1:8080/ready). Compose starts a private database, the Go service and an nginx server. Use `docker compose down` to stop the stack. The named volume retains records. Sign in again after a restart because Compose generates a new signing key.

### Native development

Install Go 1.26, Node.js 22.12 or later and PostgreSQL 17 or later. Create an empty database with permission to create tables and functions. Set the backend variables below before starting the service. Run each block in a separate terminal from the repository root.

```sh
cd backend
go mod tidy
go run .
```

```sh
cd frontend
npm install
npm run dev -- --host 127.0.0.1
```

The API applies versioned migrations on startup. The development server proxies requests to port 8080. The optional Windows launcher uses a separate local Node.js runner and data directory. Use the Go service for worker and concurrency tests.

## Configuration

| Variable | Purpose |
| --- | --- |
| `MODE` | Set to `development` only for local development. |
| `DATABASE_URL` | Backend connection string. Use verified TLS outside local development. |
| `JWT_SECRET` | Backend signing key with at least 32 random bytes. Keep it stable across deployments. |
| `ORIGIN` | Exact frontend origin, locally `http://127.0.0.1:5173`. |
| `PORT` | HTTP listening port supplied by the host. Defaults to 8080. |
| `WORKERS`, `CAPACITY`, `ATTEMPTS` | Worker count, channel capacity and attempt limit. Defaults are 4, 32 and 4. |
| `VITE_API_URL` | Public API origin for a separately hosted frontend. Leave unset for the local proxy. |

Store credentials in backend environment settings. Values prefixed with `VITE_` are visible in the browser.

## API reference

Base URL `https://settleflow-api-h6tj.onrender.com`

Use JSON request bodies up to 64 KiB. Amounts are integer paise and tax rates are basis points. Send the session token in the `Authorization` header using the Bearer scheme for protected routes.

| Method | Path | Function |
| --- | --- | --- |
| GET | [`/health`](https://settleflow-api-h6tj.onrender.com/health), [`/ready`](https://settleflow-api-h6tj.onrender.com/ready) | Check service health and database availability. |
| POST | `/demo`, `/register`, `/login` | Start a demo, register a business or sign in. |
| GET | `/api/state` | Retrieve the current workspace snapshot. |
| POST | `/api/customers`, `/api/invoices` | Create a customer or invoice. |
| POST | `/api/payments` | Submit a payment for asynchronous processing. |
| GET | `/api/jobs/{id}` | Retrieve a job outcome. |
| POST | `/api/unmatched`, `/api/match` | Record an unassigned receipt or match it to an invoice. |

See the [complete API schema](backend/openapi.json) for request fields and response definitions.

## Testing and benchmarks

Set `TEST_DATABASE_URL` to a disposable, empty database. Job-claim tests require exclusive access. Never point tests at a shared or production database.

```sh
cd backend
go mod tidy
go test ./...
go test -race ./...
go vet ./...
```

With the local stack running and Chrome installed, run the frontend checks from a separate terminal.

```sh
cd frontend
npm install
npm run build
npm test
node tests/browser.cjs
```

The [local benchmark](docs/BENCHMARKS.md) processed 6,400 synthetic payments across 12 runs with zero incorrect balances. A Node.js harness called the database functions directly. These measurements exclude Go HTTP handling and network latency.

## Deployment and limits

Render hosts the static site and Dockerized Go service. Neon stores the persistent ledger. The free API can sleep after 15 minutes without inbound requests. Processing pauses during sleep and resumes when the service wakes.

- CSV imports submit rows independently. Earlier accepted rows remain valid if a later row fails.
- The dashboard polls a workspace snapshot and displays the latest 500 activity events. Outstanding amounts are grouped by invoice issue month.
- Sign-out removes the session token from the browser. The API has no token revocation list.
- The application does not support bank settlement, refunds or certified tax reporting.

## Developer resources

[Go implementation guide](docs/GOLANG_GUIDE.md) · [Three-day learning plan](docs/LEARNING_ROADMAP.md) · [Engineering questions](docs/INTERVIEW_PREPARATION.md)
