// Usage: python .agents/skills/webapp-testing/scripts/with_server.py --server "<next start>" --port 3100 -- node docs/agents/skill-evidence/panels.mjs
import { chromium } from "playwright";
import fs from "node:fs";
const seed = JSON.parse(fs.readFileSync("e2e/.seed.json", "utf8"));
const out = process.env.SHOTS ?? "shots";
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.goto(`http://localhost:3100/en/bot/${seed.token}`);
  await page.waitForLoadState("networkidle");

  await page.getByText("Channels", { exact: true }).first().click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("heading", { name: "Viber", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/viber-panel.png` });
  const token = ["a".repeat(16), "b".repeat(16), "c".repeat(16)].join("-");
  await page.locator("#viber-token").fill(token);
  await page.getByRole("button", { name: "Connect", exact: true }).last().click();
  await page.waitForTimeout(4000);
  console.log("VIBER ALERT:", JSON.stringify(await page.getByRole("alert").allTextContents()));
  await page.screenshot({ path: `${out}/viber-after-connect.png` });

  await page.getByText("Integrations", { exact: true }).first().click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("heading", { name: "Airtable", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/airtable-panel.png` });
  await page.locator("#at-base").fill("app" + "A".repeat(14));
  await page.locator("#at-table").fill("Leads");
  await page.locator("#at-token").fill("pat" + "x".repeat(14) + "." + "y".repeat(40));
  await page.getByRole("button", { name: "Connect", exact: true }).last().click();
  await page.waitForTimeout(4000);
  console.log("AIRTABLE ALERT:", JSON.stringify(await page.getByRole("alert").allTextContents()));
  await page.screenshot({ path: `${out}/airtable-after-connect.png` });
  console.log("ERRORS", JSON.stringify(errors));
  await browser.close();
})();
