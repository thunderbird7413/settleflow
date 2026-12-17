// Simulate a worker disappearing after committing a lease, then restart the API.
const { Pool } = require("pg"),
  { spawn } = require("child_process"),
  assert = require("assert/strict");
const pool = new Pool({
  host: "127.0.0.1",
  port: 55439,
  database: "sf_benchmark",
  user: "sf",
});
async function test() {
  const q = async (sql, args) => (await pool.query(sql, args)).rows[0];
  const b = (
    await q("insert into businesses(name) values('Restart check') returning id")
  ).id;
  try {
    await q("select change_record($1,'batch','{\"count\":2}')", [b]);
    const old = await q("select * from claim(1)");
    await q(
      "update payment_jobs set available=now()-interval '1 second' where id=$1",
      [old.job],
    );
    const run = async () => {
      const child = spawn(process.execPath, ["local.cjs"], {
        stdio: "inherit",
        env: { ...process.env, SF_TEST_DATABASE: "sf_benchmark" },
      });
      try {
        for (let i = 0; i < 100; i++) {
          const row = await q(
            "select count(*) from payments join payment_jobs using(id) where business=$1 and status='Completed'",
            [b],
          );
          if (+row.count === 2 && i > 4) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw Error("Timed out");
      } finally {
        await new Promise((resolve) => {
          child.on("exit", resolve);
          if (!child.kill()) resolve();
        });
      }
    };
    await run();
    await run();
    await q("select reconcile($1,$2)", [old.job, old.token]);
    const summary = await q(
      "select sum(paid),count(*) from invoices where business=$1",
      [b],
    );
    assert.equal(+summary.sum, 25000);
    assert.equal(+summary.count, 2);
    console.log(
      "PASS queued and expired jobs survived, old lease ignored, no additional credits after second startup",
    );
  } finally {
    await q("delete from businesses where id=$1", [b]);
    await pool.end();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
