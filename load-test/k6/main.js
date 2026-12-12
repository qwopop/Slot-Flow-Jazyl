// SlotFlow user-interaction simulation (#54): protocol virtual users for four personas plus real Chromium visitors.
// Run through `npm run loadtest -- --tier 10K ...` (see load-test/run.mjs and docs/load-testing/README.md).
// Never targets /health, /api/live or /api/ready. Needs the environment in load-test mode (#37).
import http from "k6/http";
import { check, group, sleep } from "k6";
import { browser } from "k6/browser";
import { buildPlan, toScenarios } from "../lib/plan.js";

const BASE = (__ENV.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const LANGS = ["ru", "kk", "en"];
const NICHES = ["dentistry", "beauty-salons", "car-service", "lawyers", "fitness", "restaurants", "flowers", "driving-schools"];
const tenants = JSON.parse(open(__ENV.TENANTS || "../.tenants.json") /* absolute path from run.mjs */).tenants;
if (!tenants.length) throw new Error("no tenants: run `npm run loadtest:seed` first");

const plan = buildPlan(__ENV.TIER || "1K", {
  rampUpSec: Number(__ENV.RAMP_SEC || 300),
  holdSec: Number(__ENV.HOLD_SEC || 600),
  concurrency: Number(__ENV.CONCURRENCY || 0.05),
  browserShare: __ENV.BROWSER === "false" ? 0 : Number(__ENV.BROWSER_SHARE || 0.1),
  maxBrowserVus: Number(__ENV.MAX_BROWSER_VUS || 50),
  weights: __ENV.WEIGHTS ? JSON.parse(__ENV.WEIGHTS) : null,
});

export const options = {
  scenarios: toScenarios(plan),
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{persona:visitor}": ["p(95)<1500"],
    "http_req_duration{persona:customer}": ["p(95)<2000"],
    "http_req_duration{persona:owner}": ["p(95)<1500"],
    "http_req_duration{persona:webhook}": ["p(95)<1000"],
    browser_web_vital_lcp: ["p(75)<2500"],
    browser_web_vital_fcp: ["p(75)<1800"],
    browser_web_vital_inp: ["p(75)<200"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const tenant = () => tenants[(__VU + __ITER) % tenants.length]; // round-robin over the seeded bots
const lang = () => pick(LANGS);
const who = () => ({ "x-load-test-client": `vu${__VU}-${__ITER}`, "content-type": "application/json" });
const sessionId = () => `lt${__VU}x${__ITER}x${Math.random().toString(36).slice(2, 12)}`.padEnd(16, "0").slice(0, 40);

/** 60%: reads the landing page and a niche page, opens the widget. */
export function visitor() {
  const l = lang();
  const t = tenant();
  const tags = { persona: "visitor" };
  group("visitor", () => {
    check(http.get(`${BASE}/${l}`, { tags, headers: who() }), { "landing 200": (r) => r.status === 200 });
    sleep(2 + Math.random() * 6);
    check(http.get(`${BASE}/${l}/for/${pick(NICHES)}`, { tags, headers: who() }), { "niche 200": (r) => r.status === 200 });
    sleep(3 + Math.random() * 8);
    check(http.get(`${BASE}/api/widget/${t.widgetKey}`, { tags, headers: who() }), { "widget config 200": (r) => r.status === 200 });
    sleep(2 + Math.random() * 5);
    http.get(`${BASE}/${l}/blog`, { tags, headers: who() });
  });
}

const QUESTIONS = ["Сколько стоит консультация?", "Какие у вас часы работы?", "Где вы находитесь?", "Можно записаться на завтра?"];

/** 25%: chats with a bot through the widget API, waits for the answer, leaves a booking request. */
export function customer() {
  const t = tenant();
  const tags = { persona: "customer" };
  const session = sessionId();
  group("customer", () => {
    http.get(`${BASE}/api/widget/${t.widgetKey}`, { tags, headers: who() });
    const texts = [pick(QUESTIONS), "Запишите меня на завтра в 15:00, меня зовут Айдос, +7 700 000 12 34"];
    for (const text of texts) {
      const sent = http.post(`${BASE}/api/widget/${t.widgetKey}`, JSON.stringify({ session, text }), { tags, headers: who() });
      check(sent, { "message accepted": (r) => r.status === 200 });
      let after = "";
      for (let i = 0; i < 8; i++) { // poll for the answer like the widget does
        sleep(1.5);
        const poll = http.get(`${BASE}/api/widget/${t.widgetKey}?session=${session}${after}`, { tags, headers: who() });
        check(poll, { "poll 200": (r) => r.status === 200 });
        const body = poll.status === 200 ? poll.json() : null;
        if (body && body.waiting === false && body.messages && body.messages.length > 1) break;
      }
      sleep(8 + Math.random() * 12); // the customer reads and types
    }
  });
}

/** 10%: the owner opens the dashboard, searches and filters dialogs and leads. */
export function owner() {
  const t = tenant();
  const tags = { persona: "owner" };
  const h = { "x-admin-token": t.adminToken, "x-load-test-client": `vu${__VU}-${__ITER}` };
  group("owner", () => {
    check(http.get(`${BASE}/api/admin/project`, { tags, headers: h }), { "project 200": (r) => r.status === 200 });
    sleep(2 + Math.random() * 3);
    const list = http.get(`${BASE}/api/admin/conversations`, { tags, headers: h });
    check(list, { "conversations 200": (r) => r.status === 200 });
    sleep(3 + Math.random() * 5);
    for (const q of ["LT Customer " + (1 + Math.floor(Math.random() * 30)), "+7 700"]) {
      check(http.get(`${BASE}/api/admin/conversations?q=${encodeURIComponent(q)}`, { tags, headers: h }), { "search 200": (r) => r.status === 200 });
      sleep(2 + Math.random() * 4);
    }
    http.get(`${BASE}/api/admin/conversations?filter=leads`, { tags, headers: h });
    sleep(2 + Math.random() * 3);
    http.get(`${BASE}/api/admin/leads`, { tags, headers: h });
    http.get(`${BASE}/api/admin/bookings`, { tags, headers: h });
    http.get(`${BASE}/api/admin/analytics?days=30`, { tags, headers: h });
  });
}

/** 5%: Telegram webhooks with the channel secret; the worker then runs the reply and the CRM sync (fakes in load-test mode). */
export function webhook() {
  const t = tenant();
  const tags = { persona: "webhook" };
  if (!t.telegram) return;
  group("webhook", () => {
    for (let i = 0; i < 3; i++) {
      const chat = 7000000 + ((__VU * 1000 + __ITER) % 900000); // deterministic and unique per VU and iteration
      const update = { update_id: Date.now() + i, message: { message_id: __ITER * 10 + i, date: Math.floor(Date.now() / 1000), chat: { id: chat, type: "private" }, from: { id: chat, first_name: "LT Customer" }, text: QUESTIONS[(__VU + __ITER + i) % QUESTIONS.length] } };
      const r = http.post(`${BASE}/api/telegram/${t.telegram.channelId}`, JSON.stringify(update), { tags, headers: { ...who(), "x-telegram-bot-api-secret-token": t.telegram.webhookSecret } });
      check(r, { "webhook 200": (res) => res.status === 200 });
      sleep(5 + Math.random() * 10);
    }
  });
}

/** Real Chromium: the visitor journey with Core Web Vitals (k6 records browser_web_vital_* itself). */
export async function browserVisitor() {
  const page = await browser.newPage();
  const l = lang();
  try {
    await page.goto(`${BASE}/${l}`, { waitUntil: "networkidle" });
    await page.waitForSelector("h1");
    sleep(2 + Math.random() * 4);
    await page.goto(`${BASE}/${l}/for/${pick(NICHES)}`, { waitUntil: "networkidle" });
    const link = page.locator('a[href*="/create"]').first();
    if ((await link.count()) > 0) {
      await link.click();
      await page.waitForSelector("textarea, input");
      const field = page.locator("textarea, input").first();
      await field.type("Стоматология в Астане, консультация 5000 тенге");
    }
  } finally {
    await page.close();
  }
}
