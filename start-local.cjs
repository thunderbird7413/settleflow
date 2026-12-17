// Boot a dedicated password-protected cluster. Never use the machine's default database.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto");
const { spawn, execFileSync } = require("child_process");
process.chdir(__dirname);
const dir = path.resolve(".local/runtime"),
  data = path.join(dir, "database");
const bin = process.env.PG_BIN || "C:/Program Files/PostgreSQL/18/bin";
const pg = (tool, ...args) =>
  execFileSync(path.join(bin, tool + ".exe"), args, {
    stdio: "inherit",
    windowsHide: true,
  });
fs.mkdirSync(dir, { recursive: true });
const pw = path.join(dir, "db-password");
if (!fs.existsSync(pw))
  fs.writeFileSync(pw, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
process.env.PGPASSWORD = fs.readFileSync(pw, "utf8").trim();
process.env.PORT = "5173";
process.env.DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo@12345";
if (
  !fs.existsSync("frontend/dist/index.html") ||
  !fs.existsSync("frontend/node_modules/pg")
) {
  console.error(
    "Install dependencies and run npm run build in frontend first.",
  );
  process.exit(1);
}
if (!fs.existsSync(path.join(data, "PG_VERSION"))) {
  console.log(
    "Setting up your private local database. First launch may take several minutes.",
  );
  pg(
    "initdb",
    "-D",
    data,
    "--locale=C",
    "-E",
    "UTF8",
    "-U",
    "sf",
    "-A",
    "scram-sha-256",
    "--pwfile=" + pw,
  );
}
let started = false;
function stop() {
  if (started) {
    started = false;
    pg("pg_ctl", "-D", data, "stop", "-m", "fast");
  }
}
process.on("exit", stop);
pg(
  "pg_ctl",
  "-D",
  data,
  "-l",
  path.join(dir, "server.log"),
  "-o",
  "-p 55439 -h 127.0.0.1",
  "start",
);
started = true;
const child = spawn(process.execPath, ["frontend/local.cjs"], {
  stdio: "inherit",
  windowsHide: true,
});
child.on("exit", (code) => {
  stop();
  process.exit(code || 0);
});
process.on("SIGINT", () => child.kill());
process.on("SIGTERM", () => child.kill());
async function ready() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch("http://127.0.0.1:5173/ready")).ok) {
        if (process.argv.includes("--check")) {
          const r = await fetch("http://127.0.0.1:5173/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: "demo@settleflow.local",
              password: process.env.DEMO_PASSWORD,
            }),
          });
          console.log("Local demo login", r.status);
          child.kill();
          return;
        }
        console.log("Keep this window open. Press Ctrl+C to stop SettleFlow.");
        spawn("explorer.exe", ["http://127.0.0.1:5173"], {
          windowsHide: true,
        }).unref();
        return;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  console.error("Startup timed out. Inspect .local/runtime/server.log");
  child.kill();
}
ready();
