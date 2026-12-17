import { useState } from "react";
import {
  ArrowUpRight,
  Download,
  Upload,
  Wallet,
  Receipt,
  Clock,
  AlertTriangle,
  Percent,
  Activity,
  Play,
  Layers,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from "recharts";
import { Controls, Badge, PaymentList } from "./forms";
import {
  metrics,
  money,
  inv,
  date,
  stamp,
  download,
  sum,
  methods,
  Payment,
} from "./data";
const palette = [
  "#8176ff",
  "#48dcaf",
  "#ffbd67",
  "#f47b8c",
  "#83bcff",
  "#b990ff",
];
function Bars({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <>
      {rows.map(([k, v], i) => (
        <div className="bar" key={k + i}>
          <div className="row between">
            <span>{k}</span>
            <b>{money(v)}</b>
          </div>
          <div>
            <div
              style={{
                width: (v / max) * 100 + "%",
                background: palette[i % 6],
              }}
            />
          </div>
        </div>
      ))}
      {!rows.length && <p>No collections in this period.</p>}
    </>
  );
}
export function Dashboard({
  s,
  go,
  edit,
  detailed,
}: Controls & { detailed: boolean }) {
  const [from, start] = useState(""),
    [to, end] = useState("");
  const m = metrics(s, from, to || "9999-12-31");
  const distribution = ["Paid", "Partially Paid", "Pending", "Overdue"].map(
    (name, i) => ({
      name,
      value: m.bills.filter((r) => r.status === name).length,
      color: [palette[1], palette[0], palette[2], palette[3]][i],
    }),
  );
  const icons = [Receipt, Wallet, Clock, AlertTriangle, Percent, Activity];
  const queue = s.payments.filter(
    (p) => !["Completed", "Failed"].includes(p.status),
  );
  const chartProps = {
    data: m.months,
    margin: { top: 15, right: 14, left: 2, bottom: 0 },
  };
  return (
    <>
      <div className="row between filters">
        <button onClick={() => go("Worker Monitor")}>
          <i />
          {s.runner || "Go engine"} · {queue.length} in progress{" "}
          <ArrowUpRight />
        </button>
        <div className="row">
          <input
            type="date"
            aria-label="From"
            value={from}
            max={to || undefined}
            onChange={(e) => start(e.target.value)}
          />
          <span>–</span>
          <input
            type="date"
            aria-label="To"
            value={to}
            min={from || undefined}
            onChange={(e) => end(e.target.value)}
          />
          <button
            onClick={() => {
              start("");
              end("");
            }}
          >
            All time
          </button>
          {detailed && (
            <button
              onClick={() =>
                download("collections.csv", [
                  [
                    "Month",
                    "Collected INR",
                    "Outstanding by issue month INR",
                    "Completed",
                    "Failed",
                  ],
                  ...m.months.map((r) => [
                    r.month,
                    r.collected / 100,
                    r.open / 100,
                    r.completed,
                    r.failed,
                  ]),
                ])
              }
            >
              <Download />
              Export
            </button>
          )}
        </div>
      </div>
      <div className="kpis">
        {m.stats.map(([name, v], n) => {
          const Icon = icons[n];
          return (
            <article key={name}>
              <div>
                <Icon style={{ color: palette[n] }} />
                {name}
              </div>
              <strong>{v}</strong>
            </article>
          );
        })}
      </div>
      <div className="grid">
        <article>
          <h3>Cash flow</h3>
          <div className="legend">
            <span>● Collected</span>
            <span>● Outstanding by issue month</span>
          </div>
          {!m.months.length ? (
            <p>No invoices or collections yet.</p>
          ) : (
            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart {...chartProps}>
                  <defs>
                    {[0, 1].map((n) => (
                      <linearGradient
                        id={"fill" + n}
                        key={n}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor={palette[n]}
                          stopOpacity={0.33}
                        />
                        <stop
                          offset="100%"
                          stopColor={palette[n]}
                          stopOpacity={0}
                        />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="4 4"
                    stroke="var(--border)"
                  />
                  <XAxis
                    dataKey="month"
                    tickFormatter={(v) => date(v + "-01").slice(2, 6)}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => "₹" + (v / 100000).toFixed(1) + "k"}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--panel)",
                      borderColor: "var(--border)",
                    }}
                    formatter={(v: any) => money(v)}
                  />
                  {["open", "collected"].map((k, i) => (
                    <Area
                      key={k}
                      dataKey={k}
                      type="monotone"
                      stroke={palette[i]}
                      fill={"url(#fill" + i + ")"}
                      strokeWidth={2.5}
                      dot={m.months.length === 1}
                      isAnimationActive={false}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
        <article>
          <h3>Invoice status</h3>
          <div className="donut">
            <PieChart width={165} height={165}>
              <Pie
                data={distribution}
                innerRadius={56}
                outerRadius={73}
                paddingAngle={3}
                dataKey="value"
                stroke="none"
                isAnimationActive={false}
              >
                {distribution.map((r) => (
                  <Cell key={r.name} fill={r.color} />
                ))}
              </Pie>
            </PieChart>
            <div>
              {m.bills.length}
              <small>Issued</small>
            </div>
          </div>
          {distribution.map((r) => (
            <div className="status" key={r.name}>
              <i style={{ background: r.color }} />
              {r.name}
              <b>{r.value}</b>
            </div>
          ))}
        </article>
      </div>
      {detailed && (
        <>
          <p>
            Invoice metrics use issue dates and current balances. Collections
            use payment submission dates. Success rate excludes unfinished jobs.
          </p>
          <div className="grid halves">
            <article>
              <h3>Customer revenue</h3>
              <Bars rows={m.top.map((c) => [c.name, c.value])} />
            </article>
            <article>
              <h3>Collections by method</h3>
              <Bars
                rows={methods.map((k) => [
                  k,
                  sum(
                    m.ok.filter((p) => p.method === k),
                    (p) => p.amount,
                  ),
                ])}
              />
            </article>
            <article>
              <h3>Overdue balances</h3>
              <Bars
                rows={["1–30 days", "31–60 days", "61–90 days", "91+ days"].map(
                  (k, n) => [
                    k,
                    sum(
                      m.overdue.filter(
                        (i) =>
                          Math.min(
                            3,
                            Math.floor(
                              ((Date.parse(s.today) - Date.parse(i.due)) /
                                86400000 -
                                1) /
                                30,
                            ),
                          ) === n,
                      ),
                      (i) => i.total - i.paid,
                    ),
                  ],
                )}
              />
              <p>Mean settlement time · {m.days} days</p>
            </article>
            <article>
              <h3>Monthly job outcomes</h3>
              <div className="chart">
                <ResponsiveContainer>
                  <BarChart {...chartProps}>
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip contentStyle={{ background: "var(--panel)" }} />
                    <Bar dataKey="completed" fill={palette[1]} />
                    <Bar dataKey="failed" fill={palette[3]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>
          </div>
        </>
      )}
      <article>
        <div className="row between">
          <h3>Recent transactions</h3>
          <button onClick={() => go("Payments")}>
            All payments <ArrowUpRight />
          </button>
        </div>
        <PaymentList rows={m.pay.slice(0, 5)} s={s} edit={edit} />
      </article>
      {!detailed && (
        <article>
          <h3>Top customers</h3>
          <Bars rows={m.top.slice(0, 5).map((c) => [c.name, c.value])} />
        </article>
      )}
    </>
  );
}
export function Records({
  s,
  page,
  edit,
  go,
  write,
}: Controls & { page: string }) {
  const [matchError, setMatchError] = useState("");
  const [q, search] = useState(""),
    [filter, set] = useState(""),
    [offset, skip] = useState(0),
    [sort, order] = useState("Newest");
  const contains = (...t: unknown[]) =>
    t.join(" ").toLowerCase().includes(q.toLowerCase());
  const match = (v: string) => !filter || filter === v;
  const name = (id: number) => s.customers.find((c) => c.id === id)?.name;
  const customers = s.customers
    .filter(
      (c) =>
        contains(c.name, c.email) && match(c.archived ? "Archived" : "Active"),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Oldest"
          ? a.id - b.id
          : b.id - a.id,
    );
  const bills = s.invoices.filter(
    (i) => contains(inv(i.id), name(i.customer)) && match(i.status),
  );
  const payments = s.payments.filter(
    (p) =>
      contains(
        p.ref,
        inv(p.invoice),
        name(s.invoices.find((i) => i.id === p.invoice)?.customer || 0),
        p.method,
        p.id,
      ) && match(p.status),
  );
  const events = s.events.filter(
    (e) => contains(e.actor, e.event, e.detail, e.entity) && match(e.event),
  );
  const types =
    page === "Customers"
      ? ["Active", "Archived"]
      : page === "Invoices"
        ? ["Pending", "Paid", "Partially Paid", "Overdue", "Draft", "Cancelled"]
        : page === "Audit Logs"
          ? [...new Set(s.events.map((e) => e.event))]
          : ["Queued", "Processing", "Completed", "Failed", "Retry Scheduled"];
  const count =
    page === "Customers"
      ? customers.length
      : page === "Invoices"
        ? bills.length
        : page === "Audit Logs"
          ? events.length
          : payments.length;
  const slice = <T,>(arr: T[]) => arr.slice(offset, offset + 10);
  return (
    <>
      {page === "Reconciliation" && (
        <article>
          <h3>Unmatched receipts · {s.unmatched.length}</h3>
          {s.unmatched.map((r) => (
            <form
              className="row"
              key={r.id}
              onSubmit={async (e) => {
                e.preventDefault();
                const invoice = Number(
                  new FormData(e.currentTarget).get("invoice"),
                );
                setMatchError("");
                try {
                  await write("match", { id: r.id, invoice });
                } catch (e) {
                  setMatchError((e as Error).message);
                }
              }}
            >
              <span>
                {r.ref} · {money(r.amount)} · {r.method}
              </span>
              <label>
                <select name="invoice" aria-label="Assign invoice" required>
                  <option value="">Select invoice</option>
                  {s.invoices
                    .filter(
                      (i) =>
                        i.state === "Issued" && i.total - i.paid >= r.amount,
                    )
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {inv(i.id)} · {name(i.customer)} ·{" "}
                        {money(i.total - i.paid)}
                      </option>
                    ))}
                </select>
              </label>
              <button>Match receipt</button>
            </form>
          ))}
          {matchError && <p className="red">{matchError}</p>}
          <p>
            CSV receipts with a blank invoice stay here until assigned. They do
            not count toward collections.
          </p>
          <div className="row">
            {types.map((t) => (
              <button
                key={t}
                onClick={() => {
                  set(t);
                  skip(0);
                }}
              >
                {t} · {s.payments.filter((p) => p.status === t).length}
              </button>
            ))}
            <button onClick={() => go("Audit Logs")}>
              Duplicates ·{" "}
              {s.events.filter((e) => e.event === "Duplicate payment").length}
            </button>
          </div>
          <p>
            Unknown invoices are rejected before queueing. Open a job to see its
            timeline or retry eligible failures.
          </p>
        </article>
      )}
      <article>
        <div className="row tools">
          <input
            aria-label="Filter records"
            placeholder="Search records…"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              skip(0);
            }}
          />
          <select
            aria-label="Filter by status"
            value={filter}
            onChange={(e) => {
              set(e.target.value);
              skip(0);
            }}
          >
            <option value="">
              All {page === "Audit Logs" ? "events" : "statuses"}
            </option>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {page === "Customers" && (
            <select
              aria-label="Sort customers"
              onChange={(e) => {
                order(e.target.value);
                skip(0);
              }}
            >
              <option>Newest</option>
              <option>Oldest</option>
              <option>Name</option>
            </select>
          )}
          {page === "Payments" && (
            <button onClick={() => edit("CSV")}>
              <Upload />
              Import CSV
            </button>
          )}
        </div>
        {["Customers", "Invoices", "Audit Logs"].includes(page) ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {(page === "Customers"
                    ? ["Customer", "Email", "Status", "Balance"]
                    : page === "Invoices"
                      ? [
                          "Invoice",
                          "Customer",
                          "Due",
                          "Status",
                          "Total",
                          "Balance",
                        ]
                      : ["Event", "Actor", "Entity", "Detail", "Time · IST"]
                  ).map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page === "Customers"
                  ? slice(customers).map((c) => (
                      <tr key={c.id}>
                        <td>
                          <button onClick={() => edit("Customer", c.id)}>
                            {c.name}
                          </button>
                        </td>
                        <td>{c.email}</td>
                        <td>
                          <Badge v={c.archived ? "Archived" : "Active"} />
                        </td>
                        <td>
                          {money(
                            sum(
                              s.invoices.filter(
                                (i) =>
                                  i.customer === c.id && i.state === "Issued",
                              ),
                              (i) => i.total - i.paid,
                            ),
                          )}
                        </td>
                      </tr>
                    ))
                  : page === "Invoices"
                    ? slice(bills).map((i) => (
                        <tr key={i.id}>
                          <td>
                            <button onClick={() => edit("Invoice", i.id)}>
                              {inv(i.id)}
                            </button>
                          </td>
                          <td>{name(i.customer)}</td>
                          <td>{date(i.due)}</td>
                          <td>
                            <Badge v={i.status} />
                          </td>
                          <td>{money(i.total)}</td>
                          <td>
                            {i.state === "Issued"
                              ? money(i.total - i.paid)
                              : "—"}
                          </td>
                        </tr>
                      ))
                    : slice(events).map((e) => (
                        <tr key={e.id}>
                          <td>
                            #{e.id} · {e.event}
                          </td>
                          <td>{e.actor}</td>
                          <td>#{e.entity}</td>
                          <td>{e.detail}</td>
                          <td>{stamp(e.created)}</td>
                        </tr>
                      ))}
              </tbody>
            </table>
            {count === 0 && <p>No matching records.</p>}
          </div>
        ) : (
          <PaymentList s={s} edit={edit} rows={slice(payments)} />
        )}
        <div className="row between pager">
          <small>
            {count ? offset + 1 : 0}–{Math.min(offset + 10, count)} of {count}
            {page === "Audit Logs" ? " · latest 500" : ""}
          </small>
          <div className="row">
            <button disabled={!offset} onClick={() => skip(offset - 10)}>
              Previous
            </button>
            <button
              disabled={offset + 10 >= count}
              onClick={() => skip(offset + 10)}
            >
              Next
            </button>
          </div>
        </div>
      </article>
    </>
  );
}
export function Monitor({
  s,
  edit,
  write,
  showcase,
}: Controls & { showcase: boolean }) {
  const [batch, track] = useState<number[]>([]),
    [error, err] = useState(""),
    [busy, lock] = useState(false);
  const live = s.payments.filter((p) => !p.seed),
    completed = live.filter((p) => p.status === "Completed"),
    failed = live.filter((p) => p.status === "Failed");
  const active = live.filter((p) => p.status === "Processing"),
    pending = live.filter(
      (p) => p.status === "Queued" || p.status === "Retry Scheduled",
    );
  const jobs = live.filter((p) => batch.includes(p.id));
  const latency = (v: number | null) => (v === null ? "—" : v + " ms");
  async function run(count: number) {
    lock(true);
    err("");
    try {
      const r = await write("batch", { count });
      track(r.jobs.map((j: any) => j.id));
    } catch (e) {
      err((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <article>
        <div className="row between">
          <h3>{s.runner || "Go worker pool"}</h3>
          <small>{s.workers} configured workers</small>
        </div>
        <p>
          Workspace jobs only · Seed history excluded · Short jobs may finish
          between polls.
        </p>
        <div className="pipeline">
          <div>
            <Layers /> Queue <b>{pending.length}</b>
          </div>
          <span>→</span>
          <div className="pool">
            {Array.from({ length: s.workers }, (_, i) => (
              <div
                key={i}
                className={
                  active.some((p) => p.worker === i + 1) ? "working" : ""
                }
              >
                W{i + 1} ·{" "}
                {active.find((p) => p.worker === i + 1)?.ref || "No claim"}
              </div>
            ))}
          </div>
          <span>→</span>
          <div>
            <b className="green">{completed.length} matched</b>
            <b className="red">{failed.length} failed</b>
          </div>
        </div>
        <div className="row">
          {s.expires || s.local ? (
            <button disabled={busy} className="primary" onClick={() => run(5)}>
              <Play />
              Run 5 payments
            </button>
          ) : (
            <p>Start an interactive demo for synthetic batches.</p>
          )}
          {s.local &&
            [10, 100, 500, 1000].map((n) => (
              <button
                key={n}
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      "Add " +
                        n +
                        " test invoices and payments to this workspace?",
                    )
                  )
                    run(n);
                }}
              >
                {n} jobs
              </button>
            ))}
        </div>
        {error && <p className="red">{error}</p>}
        {batch.length > 0 && (
          <p>
            Latest batch · {jobs.filter((j) => j.status === "Completed").length}{" "}
            of {batch.length} completed ·{" "}
            {jobs.filter((j) => j.status === "Failed").length} failed
          </p>
        )}
      </article>
      <div className="kpis">
        {[
          ["Active claims", active.length],
          ["Without a claim here", Math.max(0, s.workers - active.length)],
          ["Last 60 seconds", s.metrics.minute + " jobs"],
          ["Retry attempts", sum(live, (p) => Math.max(0, p.attempts - 1))],
          ["Mean latency", latency(s.metrics.average)],
          ["P95 latency", latency(s.metrics.p95)],
        ].map(([k, v]) => (
          <article key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </article>
        ))}
      </div>
      <article>
        <h3>Worker activity</h3>
        <p>
          End-to-end time runs from receipt to completion. These are workspace
          observations, not load-test results.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Job</th>
                <th>Worker</th>
                <th>Attempts</th>
                <th>Status</th>
                <th>Submitted</th>
              </tr>
            </thead>
            <tbody>
              {(jobs.length ? jobs : live).slice(0, 20).map((j) => (
                <tr key={j.id}>
                  <td>
                    <button onClick={() => edit("Payment", j.id)}>
                      #{j.id} · {j.ref}
                    </button>
                  </td>
                  <td>{j.worker ? "W" + j.worker : "—"}</td>
                  <td>{j.attempts}</td>
                  <td>
                    <Badge v={j.status} />
                  </td>
                  <td>{stamp(j.created)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!live.length && (
          <p>Submit your first payment to see processing times.</p>
        )}
      </article>
      {showcase && (
        <article>
          <h3>Measured database throughput</h3>
          <p>
            Local PostgreSQL 18.1 · Node test harness · 1,000 pre-queued
            payments per run. Each payment targeted a different invoice. These
            timings exclude queue submission and HTTP.
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Consumers</th>
                  <th>Completed</th>
                  <th>Drain time</th>
                  <th>Jobs / sec</th>
                </tr>
              </thead>
              <tbody>
                {benchmark
                  .filter((r) => r.n === 1000)
                  .map((r) => (
                    <tr key={r.workers}>
                      <td>{r.workers}</td>
                      <td>{r.completed}</td>
                      <td>{r.drain_ms} ms</td>
                      <td>{r.jobs_sec}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </article>
      )}
      {showcase && (
        <div className="grid halves">
          {[
            [
              "01 · Accept once",
              "A workspace key identifies the request. Replaying the same payload returns the original job. Changing the amount returns a conflict.",
            ],
            [
              "02 · Dispatch",
              "In Go, a buffered channel wakes a fixed number of goroutines. The database retains accepted jobs even when the channel is full.",
            ],
            [
              "03 · Claim",
              "FOR UPDATE SKIP LOCKED lets workers take different jobs. A lease token fences out slow workers after recovery.",
            ],
            [
              "04 · Reconcile",
              "The worker locks the invoice and reads its current balance. The transaction commits the credit, job status and audit event together.",
            ],
            [
              "05 · Recover",
              "A failed transaction rolls back. Temporary errors use exponential backoff. An expired 30-second claim becomes eligible again.",
            ],
            [
              "06 · Measure",
              "Compare completed jobs with accepted requests. A fast HTTP 202 confirms queueing only. Check the job timeline for the final result.",
            ],
          ].map(([h, p]) => (
            <article key={h}>
              <h3>{h}</h3>
              <p>{p}</p>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
import benchmark from "./measurements.json";
