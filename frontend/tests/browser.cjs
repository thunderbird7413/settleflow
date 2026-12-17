const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const base = process.env.BASE_URL || "http://127.0.0.1:5173";
async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.on("response", (r) => {
      if (r.status() >= 400) console.log("http", r.url(), r.status());
    });
    const btn = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
    const input = (name, value) =>
      p.getByLabel(name, { exact: true }).fill(value);
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: "../docs/" + name + ".png" });
    };
    await p.goto(base);
    await see("Try Interactive Demo");
    await p.waitForTimeout(500);
    await shot("landing");
    await btn("Try Interactive Demo");
    await see("Invoice status");
    await p.waitForTimeout(600);
    await shot("overview");
    console.log("PASS demo and overview");
    await btn("Customers");
    await btn("New customer");
    const customer = "Kite " + Date.now();
    await input("Customer name", customer);
    await input("Email address", "test@example.test");
    await btn("Save customer");
    await see(customer);
    await btn("Invoices");
    await btn("New invoice");
    await input("Description", "Engineering");
    await input("Price ₹", "1000");
    await input("Tax %", "18");
    await btn("Save invoice");
    const first = p.locator("tbody tr").first();
    await first.getByText(customer, { exact: true }).waitFor();
    const number = await first.getByRole("button").first().innerText();
    await btn(number);
    const pdf = await p.pdf({ format: "A4" });
    assert(pdf.length > 5000);
    await btn("Record payment");
    await input("Amount in INR", "180");
    await input("Payment reference", "RECEIPT-1");
    await btn("Submit payment");
    await first.getByText("Partially Paid").waitFor();
    assert.match(await first.innerText(), /1,000/);
    await btn("Payments");
    await btn("RECEIPT-1");
    await btn("Replay duplicate");
    await see("Duplicate detected · No second credit");
    await p.reload();
    await btn("Invoices");
    await first.getByText("Partially Paid").waitFor();
    console.log("PASS customer, invoice, partial, duplicate, refresh");
    await btn("Payments");
    await btn("Import CSV");
    const upload = (amount) =>
      p.locator("input[type=file]").setInputFiles({
        name: "data.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "invoice,amount_inr,method,reference\n" +
            number +
            "," +
            amount +
            ",UPI,REC-2",
        ),
      });
    await upload(2000);
    await p.getByText(/Invalid invoice/).waitFor();
    await upload(1000);
    await btn("Import payments");
    await p.getByText(/1 accepted/).waitFor();
    await btn("Close");
    await btn("Invoices");
    await first.getByText("Paid", { exact: true }).waitFor();
    console.log("PASS invalid CSV rejected and valid CSV settled");
    await btn("Payments");
    await btn("Import CSV");
    await p
      .locator("input[type=file]")
      .setInputFiles({
        name: "unassigned.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "invoice,amount_inr,method,reference\n,1,UPI,UNKNOWN-1",
        ),
      });
    await btn("Import payments");
    await p.getByText(/1 unmatched/).waitFor();
    await btn("Close");
    await btn("Reconciliation");
    await p.getByLabel("Assign invoice").selectOption({ index: 1 });
    await btn("Match receipt");
    await see("UNKNOWN-1");
    await btn("Analytics");
    const file = p.waitForEvent("download");
    await btn("Export");
    assert.equal((await file).suggestedFilename(), "collections.csv");
    console.log(
      "PASS print rendering, unmatched CSV assignment and analytics download",
    );
    await btn("Engineering Showcase");
    await btn("Run 5 payments");
    await p.getByText(/5 of 5 completed/).waitFor();
    await p.waitForTimeout(200);
    await shot("workers");
    for (const page of [
      "Analytics",
      "Worker Monitor",
      "Reconciliation",
      "Audit Logs",
      "Settings",
      "Overview",
    ]) {
      await btn(page);
      await p.getByRole("heading", { name: page, exact: true }).waitFor();
    }
    console.log("PASS worker batch and navigation");
    await p.setViewportSize({ width: 390, height: 850 });
    await p.locator(".toast").waitFor({ state: "hidden" });
    await shot("mobile");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await btn("Toggle sidebar");
    await btn("Sign out");
    const email = "owner-" + Date.now() + "@example.test";
    await btn("Register");
    await input("Business name", "New firm");
    await input("Email", email);
    await input("Password", "Local-test-123");
    await p
      .getByRole("dialog")
      .getByRole("button", { name: "Register" })
      .click();
    await see("Invoice status");
    assert.equal(await p.getByText("RECEIPT-1").count(), 0);
    await btn("Toggle sidebar");
    await btn("Sign out");
    await btn("Log in");
    await input("Email", email);
    await input("Password", "Local-test-123");
    await p.getByRole("dialog").getByRole("button", { name: "Log in" }).click();
    await see("Invoice status");
    console.log("PASS mobile, registration, logout, login");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
