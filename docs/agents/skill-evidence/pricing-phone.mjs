// Phone-width check of the pricing fake door (#106). Usage: SHOT=shots/pricing-before.png with_server.py ... -- node docs/agents/skill-evidence/pricing-phone.mjs
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto("http://localhost:3100/en#plans");
await page.locator('button[data-plan="pro"]').waitFor();
await page.locator('button[data-plan="pro"]').click();
await page.waitForTimeout(600);
console.log("focused:", await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName));
console.log("pressed:", await page.locator('button[data-plan="pro"]').getAttribute("aria-pressed"));
console.log("form visible in viewport:", await page.locator("#pilot-contact").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
await page.screenshot({ path: process.env.SHOT ?? "shots/pricing.png" });
await browser.close();
