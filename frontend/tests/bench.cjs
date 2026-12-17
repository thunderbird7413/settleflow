// Benchmark only a disposable, empty local PostgreSQL database.
const { Pool } = require("pg"),
  assert = require("assert/strict");
const pool = new Pool({
  host: "127.0.0.1",
  port: 55439,
  user: "sf",
  database: "sf_benchmark",
  max: 18,
});
const query = async (q, p) => (await pool.query(q, p)).rows;
async function main() {
  assert.equal(+(await query("select count(*) n from payment_jobs"))[0].n, 0);
  const rows = [];
  for (const size of [1, 4, 8, 16])
    for (const n of [100, 500, 1000]) {
      const b = (
        await query(
          "insert into businesses(name) values('SQL benchmark') returning id",
        )
      )[0].id;
      try {
        const start = performance.now();
        await query(
          "select change_record($1,'batch',jsonb_build_object('count',$2::int))",
          [b, n],
        );
        const accepted = performance.now();
        async function worker(w) {
          let count = 0;
          while (true) {
            const [j] = await query("select * from claim($1)", [w]);
            if (!j) return count;
            await query("select reconcile($1,$2)", [j.job, j.token]);
            count++;
          }
        }
        const counts = await Promise.all(
          Array.from({ length: size }, (_, i) => worker(i + 1)),
        );
        const elapsed = performance.now() - accepted;
        const [stats] = await query(
          "select count(*) filter(where status='Completed') completed,count(*) filter(where status='Failed') failed,sum(attempts-1) retries, round((percentile_cont(.95) within group(order by extract(epoch from finished-created)*1000))::numeric,1) p95 from payments join payment_jobs using(id) where business=$1",
          [b],
        );
        const [check] = await query(
          "select count(*) bad from invoices where business=$1 and (paid<>12500 or total<>paid)",
          [b],
        );
        assert.equal(+check.bad, 0);
        assert.equal(+stats.completed, n);
        const row = {
          workers: size,
          n,
          enqueue_ms: Math.round(accepted - start),
          drain_ms: Math.round(elapsed),
          jobs_sec: Math.round((n * 1000) / elapsed),
          ...stats,
          bad: check.bad,
        };
        console.log(row);
        rows.push(row);
        require("fs").writeFileSync(
          "../benchmarks/local.json",
          JSON.stringify(rows, null, 2),
        );
      } finally {
        await query("delete from businesses where id=$1", [b]);
      }
    }
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
