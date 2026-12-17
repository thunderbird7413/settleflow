const { spawn } = require("child_process");
const child = spawn(process.execPath, ["local.cjs"], { stdio: "inherit" });
async function main() {
  try {
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch("http://127.0.0.1:5173/ready")).ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    const test = spawn(
      process.execPath,
      [process.argv[2] || "tests/browser.cjs"],
      { stdio: "inherit" },
    );
    process.exitCode = await new Promise((r) => test.on("exit", r));
  } finally {
    child.kill();
  }
}
main();
