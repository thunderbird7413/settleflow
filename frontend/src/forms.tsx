import { useState, useEffect, ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X, Plus, Trash, Printer, Download } from "lucide-react";
import {
  State,
  Invoice,
  Payment,
  EventRow,
  request,
  methods,
  money,
  date,
  stamp,
  inv,
  toPaise,
  parseCSV,
  header,
  download,
  sum,
} from "./data";
export type Controls = {
  s: State;
  go: (v: string) => void;
  edit: (kind: string, id?: number) => void;
  write: (action: string, data: unknown) => Promise<any>;
};
export function Modal({
  close,
  title,
  children,
}: {
  close: () => void;
  title: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [close]);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <article
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="row between noPrint">
          <h2>{title}</h2>
          <button title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </article>
    </div>
  );
}
export function Badge({ v }: { v: string }) {
  return (
    <span
      className={
        "pill " +
        (v === "Completed" || v === "Paid" || v === "Active"
          ? "green"
          : v === "Failed" || v === "Overdue"
            ? "red"
            : v === "Cancelled" || v === "Archived"
              ? ""
              : "gold")
      }
    >
      <i />
      {v}
    </span>
  );
}
export function PaymentList({
  s,
  edit,
  rows,
}: {
  s: State;
  edit: Controls["edit"];
  rows: Payment[];
}) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {[
              "Reference",
              "Customer",
              "Invoice",
              "Method",
              "Status",
              "Amount",
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <button onClick={() => edit("Payment", p.id)}>{p.ref}</button>
                <small>{date(p.created)}</small>
              </td>
              <td>
                {
                  s.customers.find(
                    (c) =>
                      c.id ===
                      s.invoices.find((i) => i.id === p.invoice)?.customer,
                  )?.name
                }
              </td>
              <td>
                <button onClick={() => edit("Invoice", p.invoice)}>
                  {inv(p.invoice)}
                </button>
              </td>
              <td>{p.method}</td>
              <td>
                <Badge v={p.status} />
              </td>
              <td>{money(p.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No payments found.</p>}
    </div>
  );
}
function CSV({ s, refresh }: { s: State; refresh: () => Promise<void> }) {
  const [rows, set] = useState<ReturnType<typeof parseCSV>>([]),
    [error, err] = useState(""),
    [progress, update] = useState(""),
    [busy, lock] = useState(false);
  const sample = s.invoices.find(
    (i) => i.total > i.paid && i.state === "Issued",
  );
  async function submit() {
    lock(true);
    let accepted = 0,
      unmatched = 0,
      duplicates = 0;
    const failed: string[] = [];
    for (const row of rows) {
      try {
        const r = await request(
          row.invoice ? "/api/payments" : "/api/unmatched",
          row,
        );
        if (!row.invoice) unmatched++;
        else r.duplicate ? duplicates++ : accepted++;
      } catch (e) {
        failed.push(row.ref + " · " + (e as Error).message);
      }
      update(
        accepted +
          " accepted · " +
          duplicates +
          " duplicates · " +
          failed.length +
          " rejected / " +
          rows.length +
          " · " +
          unmatched +
          " unmatched",
      );
    }
    err(failed.join(" | "));
    lock(false);
    await refresh();
  }
  return (
    <>
      <p>
        Amounts in rupees. Upload up to {s.expires ? 20 : 1000} rows, 1 MB. Each
        reference must be unique. Leave invoice blank to review a receipt in
        Reconciliation.
      </p>
      <button
        onClick={() =>
          download("template.csv", [
            header,
            [sample?.id || 1, "1.00", "UPI", "DEPOSIT-001"],
          ])
        }
      >
        <Download />
        CSV template
      </button>
      <input
        type="file"
        accept=".csv"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          set([]);
          err("");
          update("");
          if (!file) return;
          try {
            if (file.size > 1e6) throw Error("Maximum file size is 1 MB");
            set(parseCSV(await file.text(), s));
          } catch (e) {
            err((e as Error).message);
          }
        }}
      />
      {rows.length > 0 && (
        <>
          <p>
            {rows.length} payments · {money(sum(rows, (r) => r.amount))}
          </p>
          {rows.slice(0, 5).map((r) => (
            <p key={r.ref}>
              {r.invoice ? inv(r.invoice) : "Unmatched"} · {r.ref} · {r.method}{" "}
              · {money(r.amount)}
            </p>
          ))}
          <button disabled={busy} className="primary" onClick={submit}>
            Import payments
          </button>
        </>
      )}
      <p>{progress}</p>
      <p className="red">{error}</p>
    </>
  );
}
const line = () => ({ description: "", qty: "1", price: "", tax: "0" });
export function Editor({
  kind,
  id,
  s,
  edit,
  write,
  close,
  go,
}: Controls & { kind: string; id?: number; close: () => void }) {
  const client = useQueryClient();
  const [lines, set] = useState([line()]),
    [busy, lock] = useState(false),
    [error, err] = useState(""),
    [key] = useState(() => crypto.randomUUID());
  const [chosen, choose] = useState(kind === "Collect" ? id : undefined);
  const c = s.customers.find((x) => x.id === id),
    bill = s.invoices.find((x) => x.id === id),
    pay = s.payments.find((x) => x.id === id);
  const invoices = s.invoices.filter((x) => x.customer === id);
  const owned = invoices.filter((i) => i.state === "Issued");
  const current = s.invoices.find((i) => i.id === chosen);
  const items = lines.map((l) => ({
    description: l.description,
    price: toPaise(l.price),
    qty: Number(l.qty),
    tax: toPaise(l.tax),
  }));
  const total = sum(items, (l) =>
    Math.round((l.price * l.qty * (10000 + l.tax)) / 10000),
  );
  const available = s.invoices.filter(
    (i) => i.state === "Issued" && i.paid < i.total,
  );
  const active = s.customers.filter((c) => !c.archived);
  async function save(action: string, d: unknown) {
    if (busy) return;
    lock(true);
    err("");
    try {
      await write(action, d);
      close();
    } catch (e) {
      err((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function navigate(p: string) {
    close();
    go(p);
  }
  const confirmChange = (action: string) => {
    if (confirm("Confirm " + action + " for this record?"))
      save(action, { id });
  };
  const title =
    kind === "Collect"
      ? "Record payment"
      : kind === "CSV"
        ? "Import CSV"
        : kind === "Edit"
          ? "Edit customer"
          : id
            ? kind + " details"
            : "New " + kind.toLowerCase();
  return (
    <Modal title={title} close={close}>
      {kind === "CSV" ? (
        <CSV
          s={s}
          refresh={async () => {
            await client.invalidateQueries({ queryKey: ["state"] });
          }}
        />
      ) : kind === "Customer" && c ? (
        <>
          <h2>{c.name}</h2>
          <p>{c.email}</p>
          <div className="row">
            <button onClick={() => edit("Edit", id)}>Edit</button>
            <button onClick={() => confirmChange("archive")}>
              {c.archived ? "Restore" : "Archive"}
            </button>
          </div>
          <h3>
            {money(sum(owned, (i) => i.paid))} collected ·{" "}
            {money(sum(owned, (i) => i.total - i.paid))} open
          </h3>
          <h3>Invoice history</h3>
          {invoices.map((i) => (
            <button key={i.id} onClick={() => edit("Invoice", i.id)}>
              {inv(i.id)} · {money(i.total)} <Badge v={i.status} />
            </button>
          ))}
          <h3>Payment history</h3>
          <PaymentList
            s={s}
            edit={edit}
            rows={s.payments.filter((p) =>
              invoices.some((i) => i.id === p.invoice),
            )}
          />
        </>
      ) : kind === "Invoice" && bill ? (
        <>
          <div className="row between">
            <h2>{inv(bill.id)}</h2>
            <Badge v={bill.status} />
          </div>
          <h3>{s.name}</h3>
          <p>
            Bill to · {s.customers.find((c) => c.id === bill.customer)?.name}
          </p>
          <p>
            Issued {date(bill.issue)} · Due {date(bill.due)}
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Qty</th>
                  <th>Unit</th>
                  <th>Tax</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((l, i) => (
                  <tr key={i}>
                    <td>{l.description}</td>
                    <td>{l.qty}</td>
                    <td>{money(l.price)}</td>
                    <td>{l.tax / 100}%</td>
                    <td>
                      {money(
                        Math.round((l.qty * l.price * (10000 + l.tax)) / 10000),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Total {money(bill.total)} · Paid {money(bill.paid)}
          </p>
          <h2>
            Balance{" "}
            {money(bill.state === "Issued" ? bill.total - bill.paid : 0)}
          </h2>
          <div className="row noPrint">
            <button onClick={() => window.print()}>
              <Printer />
              Print / Save PDF
            </button>
            {bill.state === "Issued" && bill.paid < bill.total && (
              <button className="primary" onClick={() => edit("Collect", id)}>
                Record payment
              </button>
            )}
            {bill.state === "Draft" && (
              <button onClick={() => confirmChange("issue")}>
                Issue invoice
              </button>
            )}
            {!bill.paid && bill.state !== "Cancelled" && (
              <button onClick={() => confirmChange("cancel")}>
                Cancel invoice
              </button>
            )}
          </div>
        </>
      ) : kind === "Payment" && pay ? (
        <>
          <h2>
            {money(pay.amount)} <Badge v={pay.status} />
          </h2>
          <p>
            {pay.ref} · {inv(pay.invoice)} · {pay.method}
          </p>
          <p>
            Job #{id} ·{" "}
            {pay.seed
              ? "Historical payment"
              : pay.worker
                ? "Worker " + pay.worker
                : "Waiting for claim"}{" "}
            · {pay.attempts} attempts
          </p>
          <p>Submitted {stamp(pay.created)}</p>
          {pay.finished && <p>Finished {stamp(pay.finished)}</p>}
          {pay.reason && <p>{pay.reason}</p>}
          {pay.status === "Failed" && pay.reason === "Transient error" && (
            <button onClick={() => save("retry", { id })}>Retry job</button>
          )}
          <button
            onClick={() =>
              save("payments", {
                invoice: pay.invoice,
                ref: pay.ref,
                key: pay.idem,
                method: pay.method,
                amount: pay.amount,
              })
            }
          >
            Replay duplicate
          </button>
          {s.events
            .filter((e) => e.entity === id && /payment|retry/i.test(e.event))
            .map((e) => (
              <p key={e.id}>
                {stamp(e.created)} · {e.event}
              </p>
            ))}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            if (kind === "Customer" || kind === "Edit")
              save(id ? "edit" : "customers", { ...d, id });
            else if (kind === "Invoice") save("invoices", { ...d, items });
            else
              save("payments", {
                ...d,
                key,
                amount: toPaise(String(d.amount)),
              });
          }}
        >
          {kind === "Customer" || kind === "Edit" ? (
            <>
              <label>
                Customer name
                <input
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={c?.name}
                />
              </label>
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={180}
                  defaultValue={c?.email}
                />
              </label>
            </>
          ) : kind === "Invoice" ? (
            <>
              {!active.length && (
                <button type="button" onClick={() => edit("Customer")}>
                  Create a customer first →
                </button>
              )}
              <label>
                Customer
                <select name="customer" required>
                  {active.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="row">
                <label>
                  Issue date
                  <input
                    required
                    type="date"
                    name="issue"
                    defaultValue={s.today}
                  />
                </label>
                <label>
                  Due date
                  <input
                    required
                    type="date"
                    name="due"
                    defaultValue={new Date(Date.parse(s.today) + 14 * 86400000)
                      .toISOString()
                      .slice(0, 10)}
                  />
                </label>
              </div>
              {lines.map((l, i) => (
                <div key={i} className="line">
                  {(["description", "qty", "price", "tax"] as const).map(
                    (k, j) => (
                      <label key={k}>
                        {["Description", "Qty", "Price ₹", "Tax %"][j]}
                        <input
                          required
                          value={l[k]}
                          type={j ? "number" : "text"}
                          min={j === 3 ? 0 : j === 1 ? 1 : 0.01}
                          max={j === 3 ? 100 : j === 1 ? 10000 : 1e8}
                          maxLength={120}
                          step={j === 1 ? 1 : 0.01}
                          onChange={(e) =>
                            set(
                              lines.map((v, n) =>
                                n === i ? { ...v, [k]: e.target.value } : v,
                              ),
                            )
                          }
                        />
                      </label>
                    ),
                  )}
                  {lines.length > 1 && (
                    <button
                      title="Remove item"
                      type="button"
                      onClick={() => set(lines.filter((_, n) => n !== i))}
                    >
                      <Trash />
                    </button>
                  )}
                </div>
              ))}
              <div className="row between">
                <button
                  type="button"
                  disabled={lines.length >= 30}
                  onClick={() => set([...lines, line()])}
                >
                  <Plus />
                  Add item
                </button>
                <strong>Total {money(total || 0)}</strong>
              </div>
              <label className="row">
                <input type="checkbox" name="draft" value="true" />
                Save as draft
              </label>
            </>
          ) : (
            <>
              {!available.length && (
                <button type="button" onClick={() => edit("Invoice")}>
                  Create an open invoice first →
                </button>
              )}
              <label>
                Invoice
                <select
                  required
                  name="invoice"
                  value={chosen || ""}
                  onChange={(e) => choose(Number(e.target.value))}
                >
                  <option value="">Choose invoice</option>
                  {available.map((i) => (
                    <option key={i.id} value={i.id}>
                      {inv(i.id)} ·{" "}
                      {s.customers.find((c) => c.id === i.customer)?.name} ·{" "}
                      {money(i.total - i.paid)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Amount in INR
                <input
                  required
                  type="number"
                  name="amount"
                  step="0.01"
                  min="0.01"
                  max={
                    current ? (current.total - current.paid) / 100 : undefined
                  }
                />
              </label>
              <label>
                Method
                <select name="method">
                  {methods.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                Payment reference
                <input name="ref" required maxLength={80} />
              </label>
            </>
          )}
          <button disabled={busy} className="primary">
            {busy
              ? "Saving…"
              : kind === "Collect" || kind === "Payment"
                ? "Submit payment"
                : kind === "Invoice"
                  ? "Save invoice"
                  : "Save customer"}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="red">
          {error}
        </p>
      )}
    </Modal>
  );
}
