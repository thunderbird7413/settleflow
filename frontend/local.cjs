// Local development only. All ledger operations use the same SQL as the Go service.
const { Pool } = require("pg"),
  bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken");
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto");
const secret = crypto.randomBytes(48);
const port = Number(process.env.PORT || 5173);
const pool = new Pool({
  host: "127.0.0.1",
  user: "sf",
  database:
    process.env.SF_TEST_DATABASE === "sf_benchmark"
      ? "sf_benchmark"
      : "postgres",
  port: 55439,
  max: 10,
  options: "-c timezone=Asia/Kolkata -c statement_timeout=15000",
});
const read = (file) =>
  fs.readFileSync(path.join(__dirname, "../backend", file), "utf8");
async function transaction(f) {
  const connection = await pool.connect();
  try {
    await connection.query("begin");
    const result = await f(connection);
    await connection.query("commit");
    return result;
  } catch (e) {
    await connection.query("rollback");
    throw e;
  } finally {
    connection.release();
  }
}
async function create({ name, email, password }, demo, seed = false) {
  const hash = demo ? null : await bcrypt.hash(password, 11);
  return transaction(async (c) => {
    const b = (
      await c.query(
        "insert into businesses(name,expires) values($1,case when $2 then now()+interval '2 hours' end) returning id",
        [demo ? "Northstar Studio" : name, demo],
      )
    ).rows[0].id;
    if (!demo)
      await c.query("insert into users values($1,$2,$3)", [email, hash, b]);
    if (demo || seed) await c.query("select seed($1)", [b]);
    return b;
  });
}
async function worker(index) {
  let wait = 250;
  try {
    const job = (await pool.query("select * from claim($1)", [index])).rows[0];
    if (job) {
      wait = 0;
      try {
        await pool.query("select reconcile($1,$2)", [job.job, job.token]);
      } catch {
        await pool.query("select reschedule($1,$2,4)", [job.job, job.token]);
      }
    }
  } catch {
    wait = 2000;
  }
  setTimeout(() => worker(index), wait);
}
async function handle(req, res) {
  const send = (code, data) => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  const fail = (status, error) => send(status, { error });
  const route = req.url.split("?")[0];
  if (
    !["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host) ||
    (req.headers.origin && req.headers.origin !== "http://" + req.headers.host)
  )
    return fail(403, "Local requests only");
  try {
    if (req.method === "GET") {
      if (route === "/docs") return send(200, JSON.parse(read("openapi.json")));
      if (["/ready", "/health"].includes(route)) {
        await pool.query("select 1");
        return send(200, { ok: true });
      }
      if (!route.startsWith("/api/")) {
        const asset = /^\/(assets\/[\w.-]+|mark.svg)$/.test(route)
          ? route
          : "/index.html";
        const file = path.join(__dirname, "dist", asset);
        const type = {
          ".css": "text/css",
          ".js": "text/javascript",
          ".svg": "image/svg+xml",
          ".html": "text/html",
        }[path.extname(file)];
        if (!type || !fs.existsSync(file)) return fail(404, "Build missing");
        res.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 65536) return fail(413, "Request too large");
    }
    const d = JSON.parse(raw || "{}");
    if (
      req.method === "POST" &&
      ["/demo", "/register", "/login"].includes(route)
    ) {
      const demo = route === "/demo";
      let b;
      if (!demo) {
        d.email = String(d.email).trim().toLowerCase();
        if (
          !/^\S+@\S+\.\S+$/.test(d.email) ||
          typeof d.password !== "string" ||
          Buffer.byteLength(d.password) < 10 ||
          Buffer.byteLength(d.password) > 72
        )
          return fail(400, "Check email and password length");
      }
      if (route === "/login") {
        const user = (
          await pool.query("select * from users where email=$1", [d.email])
        ).rows[0];
        if (!user || !(await bcrypt.compare(d.password, user.hash)))
          return fail(401, "Incorrect email or password");
        b = user.business;
      } else b = await create(d, demo);
      return send(200, {
        token: jwt.sign({ sub: b }, secret, { expiresIn: demo ? "2h" : "8h" }),
      });
    }
    let b;
    try {
      b = jwt.verify(req.headers.authorization.slice(7), secret).sub;
    } catch {
      return fail(401, "Please sign in again");
    }
    if (route === "/api/state") {
      const s = (await pool.query("select snapshot($1) as s", [b])).rows[0].s;
      if (!s) return fail(401, "Session expired");
      return send(200, {
        ...s,
        workers: 4,
        local: true,
        runner: "Local Node runner",
      });
    }
    if (/^\/api\/jobs\/\d+$/.test(route)) {
      const job = (
        await pool.query(
          "select p.id,status,attempts,reason from payments p join payment_jobs using(id) where business=$1 and p.id=$2",
          [b, route.split("/").pop()],
        )
      ).rows[0];
      return job ? send(200, job) : fail(404, "Job unavailable");
    }
    if (req.method !== "POST" || !route.startsWith("/api/"))
      return fail(404, "Unknown route");
    const action = route.slice(5);
    if (req.headers["idempotency-key"]) d.key = req.headers["idempotency-key"];
    const result = (
      await pool.query("select change_record($1,$2,$3) as data", [b, action, d])
    ).rows[0].data;
    if (result.conflict)
      return fail(409, "Reference or key already used with another payment");
    if (action === "payments") result.url = "/api/jobs/" + result.id;
    send(
      ["payments", "retry", "batch", "match"].includes(action) ? 202 : 201,
      result,
    );
  } catch (e) {
    fail(
      422,
      e.code === "P0001"
        ? e.message
        : e.code === "23505"
          ? "Already registered. Try signing in."
          : "Check the supplied fields",
    );
  }
}
async function main() {
  await transaction(async (c) => {
    await c.query(
      "create table if not exists migrations(version text primary key)",
    );
    for (const v of ["001", "002", "003"]) {
      const changed = await c.query(
        "insert into migrations values($1) on conflict do nothing",
        [v],
      );
      if (changed.rowCount) await c.query(read(v + ".sql"));
    }
  });
  if (
    process.env.DEMO_PASSWORD &&
    !(
      await pool.query(
        "select 1 from users where email='demo@settleflow.local'",
      )
    ).rowCount
  )
    await create(
      {
        email: "demo@settleflow.local",
        name: "Northstar Studio",
        password: process.env.DEMO_PASSWORD,
      },
      false,
      true,
    );
  for (let i = 1; i <= 4; i++) worker(i);
  setInterval(
    () =>
      pool.query("delete from businesses where expires<now()").catch(() => {}),
    60000,
  );
  http
    .createServer(handle)
    .listen(port, "127.0.0.1", () =>
      console.log("Local development · http://127.0.0.1:" + port),
    );
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
