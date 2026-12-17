import Papa from "papaparse";
import { z } from "zod";
export type Customer = {
  id: number;
  name: string;
  email: string;
  archived: boolean;
};
export type Line = {
  description: string;
  price: number;
  qty: number;
  tax: number;
};
export type Invoice = {
  id: number;
  customer: number;
  issue: string;
  due: string;
  total: number;
  paid: number;
  state: string;
  status: string;
  items: Line[];
  settled: string | null;
};
export type Payment = {
  id: number;
  invoice: number;
  ref: string;
  idem: string;
  amount: number;
  method: string;
  status: string;
  created: string;
  finished: string | null;
  worker: number | null;
  attempts: number;
  reason: string | null;
  seed: boolean;
  available: string;
};
export type EventRow = {
  id: number;
  actor: string;
  event: string;
  entity: number;
  created: string;
  detail: string;
};
export type State = {
  unmatched: Pick<Payment, "id" | "ref" | "method" | "amount" | "created">[];
  name: string;
  today: string;
  expires: string | null;
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  events: EventRow[];
  workers: number;
  local: boolean;
  runner?: string;
  metrics: { minute: number; average: number | null; p95: number | null };
  totals: Record<string, number>;
};
export const methods = [
  "UPI",
  "Bank Transfer",
  "Cash",
  "Cheque",
  "Card",
] as const;
export const money = (v: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: v % 100 ? 2 : 0,
    minimumFractionDigits: v % 100 ? 2 : 0,
  }).format(v / 100);
export const date = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
export const stamp = (s: string) =>
  date(s) +
  " · " +
  new Date(s).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" });
export const inv = (n: number) => "INV-" + String(n).padStart(4, "0");
export const sum = <T>(rows: T[], f: (r: T) => number) =>
  rows.reduce((a, r) => a + f(r), 0);
export const pct = (n: number, d: number) =>
  d ? ((n / d) * 100).toFixed(1) + "%" : "—";
export const toPaise = (s: string) =>
  /^\d{1,10}(\.\d{1,2})?$/.test(s)
    ? Number(s.split(".")[0]) * 100 +
      Number((s.split(".")[1] || "").padEnd(2, "0"))
    : NaN;
export const day = (iso: string) =>
  new Date(Date.parse(iso) + 19800000).toISOString().slice(0, 10);
export const api = import.meta.env.VITE_API_URL || "";
export async function request(path: string, data?: unknown) {
  const token = sessionStorage.getItem("sf");
  const res = await fetch(api + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 401 && path.startsWith("/api/")) {
    sessionStorage.removeItem("sf");
    location.reload();
  }
  if (res.status >= 500) throw Error("Service unavailable. Please retry.");
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed");
  return result;
}
export const download = (file: string, rows: unknown[][]) => {
  const url = URL.createObjectURL(
    new Blob([Papa.unparse(rows, { escapeFormulae: true })], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
export const header = ["invoice", "amount_inr", "method", "reference"];
export function parseCSV(text: string, s: State) {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  const rows = result.data;
  if (
    result.errors.length ||
    rows.shift()?.join() !== header.join() ||
    !rows.length ||
    rows.length > (s.expires ? 20 : 1000)
  )
    throw Error(
      "Use the template and include 1–" + (s.expires ? 20 : 1000) + " rows.",
    );
  const balance = new Map(
    s.invoices
      .filter((i) => i.state === "Issued")
      .map((i) => [i.id, i.total - i.paid]),
  );
  const refs = new Set<string>();
  return rows.map((row, i) => {
    const [id, inr, method, ref] = row.map((x) => x.trim());
    const invoice = Number(id?.replace(/^INV-/i, "")),
      amount = toPaise(inr);
    const left = balance.get(invoice) || 0;
    if (
      row.length !== 4 ||
      !Number.isSafeInteger(invoice) ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      (id !== "" && (!invoice || amount > left)) ||
      amount > 100000000000 ||
      !z.enum(methods).safeParse(method).success ||
      !ref ||
      ref.length > 80 ||
      refs.has(ref.toUpperCase())
    )
      throw Error(
        "Invalid invoice, balance, method or reference on line " + (i + 2),
      );
    refs.add(ref.toUpperCase());
    balance.set(invoice, left - amount);
    return { invoice, amount, method, ref, key: "csv:" + ref.toUpperCase() };
  });
}
export function metrics(s: State, from: string, to: string) {
  const bills = s.invoices.filter(
    (i) => i.state === "Issued" && i.issue >= from && i.issue <= to,
  );
  const pay = s.payments.filter(
    (p) => day(p.created) >= from && day(p.created) <= to,
  );
  const ok = pay.filter((p) => p.status === "Completed");
  const total = sum(bills, (i) => i.total),
    received = sum(bills, (i) => i.paid);
  const overdue = bills.filter((i) => i.status === "Overdue");
  const settled = bills.filter((i) => i.settled);
  const months: Record<
    string,
    {
      month: string;
      collected: number;
      open: number;
      completed: number;
      failed: number;
    }
  > = {};
  function bucket(key: string) {
    const month = key.slice(0, 7);
    return (months[month] ??= {
      month,
      collected: 0,
      open: 0,
      completed: 0,
      failed: 0,
    });
  }
  for (const i of bills) bucket(i.issue).open += i.total - i.paid;
  for (const p of pay) {
    const m = bucket(day(p.created));
    if (p.status === "Completed") {
      m.collected += p.amount;
      m.completed++;
    }
    if (p.status === "Failed") m.failed++;
  }
  const top = s.customers
    .map((c) => ({
      ...c,
      value: sum(
        ok.filter(
          (p) => s.invoices.find((i) => i.id === p.invoice)?.customer === c.id,
        ),
        (p) => p.amount,
      ),
    }))
    .sort((a, b) => b.value - a.value)
    .filter((c) => c.value > 0);
  return {
    bills,
    pay,
    ok,
    top,
    months: Object.values(months).sort((a, b) =>
      a.month.localeCompare(b.month),
    ),
    overdue,
    stats: [
      ["Total invoiced", money(total)],
      ["Collected", money(sum(ok, (p) => p.amount))],
      ["Outstanding", money(total - received)],
      ["Overdue", money(sum(overdue, (i) => i.total - i.paid))],
      ["Collection rate", pct(received, total)],
      [
        "Job success",
        pct(
          ok.length,
          ok.length + pay.filter((p) => p.status === "Failed").length,
        ),
      ],
    ],
    days: settled.length
      ? (
          sum(settled, (i) =>
            Math.max(
              0,
              (Date.parse(i.settled!) - Date.parse(i.issue)) / 86400000,
            ),
          ) / settled.length
        ).toFixed(1)
      : "—",
  };
}
