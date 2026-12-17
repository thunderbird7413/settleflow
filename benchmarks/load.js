import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Rate } from "k6/metrics";
const count = Number(__ENV.N || 100),
  mode = __ENV.MODE || "shared";
const base = "http://127.0.0.1:8080";
if (
  ![100, 500, 1000].includes(count) ||
  !["shared", "duplicate", "unique"].includes(mode)
)
  throw Error("Choose N and MODE from the documented combinations");
export const options = {
  scenarios: {
    payments: {
      executor: "shared-iterations",
      vus: 12,
      iterations: count,
      maxDuration: "5m",
    },
  },
  thresholds: { checks: ["rate==1"] },
};
const ack = new Trend("accept_ms", true),
  end = new Trend("observed_completion_ms", true),
  success = new Rate("completed");
const headers = (token) => ({
  headers: {
    "Content-Type": "application/json",
    Authorization: "Bearer " + token,
  },
});
const post = (url, d, t) =>
  http.post(base + url, JSON.stringify(d), headers(t));
export function setup() {
  const token = post("/register", {
    name: "k6 disposable",
    email: "k6-" + Date.now() + "@example.test",
    password: "test-workspace-" + Math.random(),
  }).json("token");
  const customer = post(
    "/api/customers",
    { name: "Load test", email: "load@example.test" },
    token,
  ).json("id");
  const ids = [];
  for (let i = 0; i < (mode === "unique" ? count : 1); i++)
    ids.push(
      post(
        "/api/invoices",
        {
          customer,
          issue: "2026-01-01",
          due: "2026-12-31",
          items: [
            {
              description: "Test",
              price: mode === "shared" ? count * 100 : 100,
              qty: 1,
              tax: 0,
            },
          ],
        },
        token,
      ).json("id"),
    );
  return { token, ids };
}
import exec from "k6/execution";
export default function ({ token, ids }) {
  const i = exec.scenario.iterationInTest,
    ref = "K6-" + (mode === "duplicate" ? 0 : i);
  const t = Date.now(),
    r = post(
      "/api/payments",
      {
        invoice: ids[i % ids.length],
        ref,
        key: ref,
        amount: 100,
        method: "UPI",
      },
      token,
    );
  ack.add(Date.now() - t);
  if (!check(r, { accepted: (r) => r.status === 202 })) {
    success.add(false);
    return;
  }
  for (let j = 0; j < 100; j++) {
    const job = http.get(base + r.json("url"), headers(token)).json();
    if (job.status === "Completed") {
      end.add(Date.now() - t);
      success.add(true);
      return;
    }
    if (job.status === "Failed") break;
    sleep(0.1);
  }
  success.add(false);
}
export function teardown({ token }) {
  const s = http.get(base + "/api/state", headers(token)).json();
  const expected = mode === "duplicate" ? 1 : count;
  check(s, {
    balanced: (s) => s.totals.collected === expected * 100,
    unique: (s) => s.payments.length === expected,
    complete: (s) => s.payments.every((p) => p.status === "Completed"),
  });
  console.log(
    JSON.stringify({
      mode,
      count,
      completed: s.payments.filter((p) => p.status === "Completed").length,
      retries: s.payments.reduce((a, p) => a + p.attempts - 1, 0),
      metrics: s.metrics,
    }),
  );
}
