const { test } = require("node:test"),
  assert = require("node:assert/strict");
const base = process.env.BASE_URL || "http://127.0.0.1:5173";
test("unassigned receipt is isolated and credited only after matching", async () => {
  const a = await auth(),
    b = await auth(),
    s = await state(a);
  const invoice = s.invoices.find((i) => i.total - i.paid >= 100).id;
  const { id } = await post(a, "unmatched", {
    amount: 100,
    method: "UPI",
    ref: "pending-1",
  });
  assert.equal((await state(a)).totals.collected, s.totals.collected);
  await post(b, "match", { id, invoice }, 422);
  const r = await post(a, "match", { id, invoice }, 202);
  await wait(a, r.id);
  assert.equal((await state(a)).totals.collected, s.totals.collected + 100);
  assert.equal((await state(a)).unmatched.length, 0);
  await post(a, "match", { id, invoice }, 422);
});
async function call(path, token, data, status = 200) {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const d = await r.json();
  assert.equal(r.status, status, path + " " + (d.error || ""));
  return d;
}
const auth = async () => (await call("/demo", "", {})).token;
const post = (t, action, d, status = 201) =>
  call("/api/" + action, t, d, status);
const state = (t) => call("/api/state", t);
async function wait(t, id) {
  for (let i = 0; i < 60; i++) {
    const j = await call("/api/jobs/" + id, t);
    if (["Completed", "Failed"].includes(j.status)) return j;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail("job timeout");
}
test("protected endpoints, isolation, conflicting keys, tax, full payment and concurrent replays", async () => {
  await call("/api/state", "", null, 401);
  const a = await auth(),
    b = await auth();
  const c = await post(a, "customers", {
    name: "Test customer",
    email: "customer@example.test",
  });
  await post(b, "archive", { id: c.id }, 422);
  const { id } = await post(a, "invoices", {
    customer: c.id,
    issue: "2026-01-01",
    due: "2026-02-01",
    items: [
      { qty: 2, price: 10000, tax: 1800, description: "A" },
      { qty: 1, price: 125, tax: 1000, description: "B" },
    ],
  });
  const invoice = async () =>
    (await state(a)).invoices.find((i) => i.id === id);
  assert.equal((await invoice()).total, 23738);
  const d = {
    invoice: id,
    ref: "same",
    method: "UPI",
    amount: 10000,
    key: "same",
  };
  await post(b, "payments", d, 422);
  const all = await Promise.all(
    Array.from({ length: 12 }, () => post(a, "payments", d, 202)),
  );
  assert.equal(new Set(all.map((x) => x.id)).size, 1);
  await call("/api/jobs/" + all[0].id, b, null, 404);
  await post(a, "payments", { ...d, amount: 400 }, 409);
  await post(a, "payments", { ...d, key: "diff" }, 409);
  await wait(a, all[0].id);
  assert.equal((await invoice()).paid, 10000);
  await post(
    a,
    "payments",
    { ...d, amount: 20000, key: "over", ref: "over" },
    422,
  );
  const jobs = await Promise.all(
    [1, 2].map((n) =>
      post(
        a,
        "payments",
        { ...d, amount: 6869, key: "k" + n, ref: "r" + n },
        202,
      ),
    ),
  );
  await Promise.all(jobs.map((j) => wait(a, j.id)));
  assert.equal((await invoice()).status, "Paid");
  assert.equal((await invoice()).paid, 23738);
  assert((await state(a)).events.some((e) => e.event === "Duplicate payment"));
  assert(!(await state(b)).invoices.some((i) => i.id === id));
});
test("draft, issue, cancellation, archive, restore and retry", async () => {
  const t = await auth(),
    s = await state(t);
  const c = s.customers[0];
  const i = await post(t, "invoices", {
    customer: c.id,
    draft: true,
    issue: s.today,
    due: s.today,
    items: [{ qty: 1, price: 100, tax: 0, description: "Test" }],
  });
  await post(t, "issue", i);
  await post(t, "cancel", i);
  await post(t, "archive", c);
  await post(t, "archive", c);
  const fail = s.payments.find((p) => p.status === "Failed");
  await post(t, "retry", { id: fail.id }, 202);
  assert.equal((await wait(t, fail.id)).status, "Completed");
  await post(t, "retry", { id: fail.id }, 422);
});
