import vm from "node:vm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import { decrypt } from "@/server/crypto";
import { buildSheetRow, checkSheets, connectSheets, disconnectSheets, isScriptUrl, resyncSheets, setSheetsFetch, sheetsInfo, startSheets, syncLeadToSheet } from "@/server/integrations/google-sheets";
import { sheetsScript } from "@/server/integrations/sheets-script";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setSheetsFetch(null));

const URL_OK = "https://script.google.com/macros/s/AKfycbxTESTDEPLOYMENTID1234567890/exec";

// ---------- a tiny fake of Google Sheets + Apps Script, running the REAL script text ----------

class FakeRange {
  constructor(private sheet: FakeSheet, private r: number, private c: number, private nr: number, private nc: number) {}
  getValues() {
    return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => this.sheet.cells[this.r - 1 + i]?.[this.c - 1 + j] ?? ""));
  }
  setNumberFormat(f: string) {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.formats.set(`${this.r + i}:${this.c + j}`, f);
    return this;
  }
  setValues(v: unknown[][]) {
    v.forEach((row, i) => row.forEach((val, j) => {
      // Sheets would parse "+7702..." as a number and "=1+1" as a formula unless the cell is formatted as plain text.
      if (this.sheet.formats.get(`${this.r + i}:${this.c + j}`) !== "@" && /^[=+]/.test(String(val))) throw new Error("would be parsed as formula/number");
      (this.sheet.cells[this.r - 1 + i] ??= [])[this.c - 1 + j] = val;
    }));
    return this;
  }
  setFontWeight() {
    return this;
  }
}
class FakeSheet {
  cells: unknown[][] = [];
  formats = new Map<string, string>();
  frozen = 0;
  getLastRow() {
    return this.cells.length;
  }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    return new FakeRange(this, r, c, nr, nc);
  }
  setFrozenRows(n: number) {
    this.frozen = n;
  }
}
function fakeAppsScript(script: string) {
  const sheets = new Map<string, FakeSheet>();
  const book = {
    getSheetByName: (n: string) => sheets.get(n) ?? null,
    insertSheet: (n: string) => (sheets.set(n, new FakeSheet()), sheets.get(n)!),
  };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => book },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s: string) => ({ content: s, setMimeType() { return this; } }) },
    JSON,
    String,
    Array,
  });
  vm.runInContext(script, ctx);
  return {
    sheets,
    post(body: unknown): { ok: boolean; error?: string; updated?: boolean } {
      const out = vm.runInContext(`doPost(${JSON.stringify({ postData: { contents: JSON.stringify(body) } })})`, ctx) as { content: string };
      return JSON.parse(out.content);
    },
  };
}

/** Plays the part of Google: POST /exec runs the script and answers with a redirect to the result page, like the real thing. */
function fakeGoogle(secret: string, locale: "en" | "ru" | "kk" = "ru", opts: { html?: boolean } = {}) {
  const app = fakeAppsScript(sheetsScript(secret, locale));
  const calls: { url: string; method: string }[] = [];
  const results = new Map<string, string>();
  setSheetsFetch(async (url, init) => {
    calls.push({ url, method: init?.method ?? "GET" });
    if (opts.html) return new Response("<html>Sign in to Google</html>", { status: 200 });
    if (url.startsWith("https://script.google.com/macros/s/") && init?.method === "POST") {
      const key = `k${results.size}`;
      results.set(key, JSON.stringify(app.post(JSON.parse(String(init.body)))));
      return new Response(null, { status: 302, headers: { location: `https://script.googleusercontent.com/macros/echo?user_content_key=${key}` } });
    }
    if (url.startsWith("https://script.googleusercontent.com/macros/echo")) return new Response(results.get(new URL(url).searchParams.get("user_content_key")!) ?? "{}", { status: 200 });
    return new Response("nope", { status: 500 });
  });
  return { app, calls };
}

async function started() {
  const { project } = await makeProject();
  const info = await startSheets(project.id);
  const secret = decrypt((await sql`SELECT secret FROM google_sheets WHERE project_id = ${project.id}`)[0].secret as string);
  return { project, info, secret };
}

async function addLead(projectId: string, v: { name?: string; phone?: string; request?: string; test?: boolean; fields?: object } = {}) {
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${`ext${Math.random()}`}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test) VALUES (${projectId}, ${cu.id}, 'telegram', ${!!v.test}) RETURNING id`;
  const [l] = await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, fields)
    VALUES (${projectId}, ${cv.id}, ${cu.id}, ${v.name ?? "Арман"}, ${v.phone ?? "+77023367482"}, ${v.request ?? "Стрижка"}, ${sql.json((v.fields ?? {}) as never)}::jsonb) RETURNING id`;
  return l.id as string;
}

describe("the script the owner pastes", () => {
  it("creates headers, adds and updates rows by lead id, and keeps everything as plain text", () => {
    const { post, sheets } = fakeAppsScript(sheetsScript("s3cret", "en"));
    expect(post({ secret: "s3cret", action: "ping" })).toEqual({ ok: true });
    const sheet = sheets.get("SlotFlow leads")!;
    expect(sheet.cells[0]).toEqual(["ID", "Date", "Name", "Phone", "Request", "Status", "Channel", "Details"]);
    expect(sheet.frozen).toBe(1);

    expect(post({ secret: "s3cret", action: "upsert", row: ["L1", "2026-12-10 14:22", "Arman", "+77023367482", "=HYPERLINK(\"http://evil\")", "New", "Telegram", ""] })).toEqual({ ok: true, updated: false });
    expect(post({ secret: "s3cret", action: "upsert", row: ["L2", "2026-12-10 15:00", "Aigerim", "+77012345678", "Facial", "New", "Email", ""] })).toEqual({ ok: true, updated: false });
    expect(sheet.cells).toHaveLength(3);
    expect(sheet.cells[1][3]).toBe("+77023367482"); // the "+" survives
    expect(sheet.cells[1][4]).toBe('=HYPERLINK("http://evil")'); // stored as text, never evaluated

    // the lead changes: its row is rewritten, not duplicated
    expect(post({ secret: "s3cret", action: "upsert", row: ["L1", "2026-12-10 14:22", "Арман Муратов", "+77023367482", "Стрижка", "Won", "Telegram", ""] })).toEqual({ ok: true, updated: true });
    expect(sheet.cells).toHaveLength(3);
    expect(sheet.cells[1][2]).toBe("Арман Муратов");
    expect(sheet.cells[1][5]).toBe("Won");
    expect(sheet.cells[2][0]).toBe("L2");
  });

  it("refuses calls without the secret and survives bad input", () => {
    const { post, sheets } = fakeAppsScript(sheetsScript("s3cret", "en"));
    expect(post({ secret: "wrong", action: "upsert", row: ["L1"] })).toEqual({ ok: false, error: "bad_secret" });
    expect(post({ action: "upsert", row: ["L1"] })).toEqual({ ok: false, error: "bad_secret" });
    expect(sheets.size).toBe(0);
    expect(post({ secret: "s3cret", action: "upsert" }).ok).toBe(false); // no row
  });

  it("is generated in the owner's language and never lets the secret break out of the code", () => {
    expect(sheetsScript("a", "ru")).toContain('"Телефон"');
    expect(sheetsScript("a", "kk")).toContain('"Телефон"');
    const hostile = sheetsScript('x"; evil(); //', "en");
    const { post } = fakeAppsScript(hostile);
    expect(post({ secret: 'x"; evil(); //', action: "ping" })).toEqual({ ok: true });
  });
});

describe("connecting google sheets", () => {
  it("accepts only Apps Script web app addresses", () => {
    expect(isScriptUrl(URL_OK)).toBe(true);
    expect(isScriptUrl("https://script.google.com/a/macros/example.com/s/AKfycbxTESTDEPLOYMENTID1234567890/exec")).toBe(true);
    expect(isScriptUrl("https://script.google.com/macros/s/AKfycbxTESTDEPLOYMENTID1234567890/dev")).toBe(false);
    expect(isScriptUrl("http://script.google.com/macros/s/AKfycbxTESTDEPLOYMENTID1234567890/exec")).toBe(false);
    expect(isScriptUrl("https://evil.example.com/macros/s/AKfycbxTESTDEPLOYMENTID1234567890/exec")).toBe(false);
    expect(isScriptUrl("https://script.google.com.evil.com/macros/s/AKfycbxTESTDEPLOYMENTID1234567890/exec")).toBe(false);
    expect(isScriptUrl("https://docs.google.com/spreadsheets/d/abc/edit")).toBe(false);
  });

  it("hands out a script with the secret, then proves the deployment works before saving it", async () => {
    const { project, info, secret } = await started();
    expect(info).toMatchObject({ enabled: true, connected: false });
    expect((info as { script: string }).script).toContain(secret);
    await expect(connectSheets(project.id, "https://example.com/x")).rejects.toMatchObject({ code: "sheets_bad_url" });

    const g = fakeGoogle(secret);
    const done = await connectSheets(project.id, URL_OK);
    expect(done).toMatchObject({ connected: true, last_error: null });
    expect(g.calls.map((c) => c.method)).toEqual(["POST", "GET"]); // POST, then the redirect is followed with GET
    expect(g.app.sheets.get("Заявки SlotFlow")!.cells).toHaveLength(1); // header row created by the test call
  });

  it("never stores the secret or the web app address in clear text (#6)", async () => {
    const { project, secret } = await started();
    fakeGoogle(secret);
    await connectSheets(project.id, URL_OK);
    const [row] = await sql`SELECT secret, url FROM google_sheets WHERE project_id = ${project.id}`;
    expect(row.secret).toMatch(/^v1\./);
    expect(row.url).toMatch(/^v1\./);
    expect(row.secret).not.toContain(secret);
    expect(row.url).not.toContain("AKfycbx");
    expect(decrypt(row.url)).toBe(URL_OK);
    // the dashboard still shows the matching script, and a sync still reaches the sheet
    expect(((await sheetsInfo(project.id)) as { script: string }).script).toContain(secret);
    const leadId = await addLead(project.id);
    await syncLeadToSheet({ projectId: project.id, leadId });
    expect((await sheetsInfo(project.id)) as object).toMatchObject({ connected: true, last_error: null, synced_count: 1 });
  });

  it("keeps working for rows saved in clear text before the fix, and encrypts them on first use (#6)", async () => {
    const { project } = await makeProject();
    await sql`INSERT INTO google_sheets (project_id, secret, url) VALUES (${project.id}, 'legacy-plain-secret', ${URL_OK})`;
    fakeGoogle("legacy-plain-secret");
    const leadId = await addLead(project.id);
    await syncLeadToSheet({ projectId: project.id, leadId });
    expect(await sheetsInfo(project.id)).toMatchObject({ connected: true, last_error: null, synced_count: 1 });
    const [row] = await sql`SELECT secret, url FROM google_sheets WHERE project_id = ${project.id}`;
    expect(row.secret).toMatch(/^v1\./);
    expect(row.url).toMatch(/^v1\./);
    expect(decrypt(row.secret)).toBe("legacy-plain-secret");
  });

  it("explains the common mistakes", async () => {
    const { project, secret } = await started();
    fakeGoogle("some-other-secret");
    await expect(connectSheets(project.id, URL_OK)).rejects.toMatchObject({ status: 400, code: "sheets_bad_secret" });
    fakeGoogle(secret, "ru", { html: true });
    await expect(connectSheets(project.id, URL_OK)).rejects.toMatchObject({ status: 400, code: "sheets_not_open" });
    expect((await sheetsInfo(project.id) as { connected: boolean }).connected).toBe(false);
  });

  it("refuses redirects to anywhere but Google", async () => {
    const { project } = await started();
    setSheetsFetch(async () => new Response(null, { status: 302, headers: { location: "https://evil.example.com/steal" } }));
    await expect(connectSheets(project.id, URL_OK)).rejects.toMatchObject({ code: "sheets_unreachable" });
  });
});

describe("leads reach the sheet", () => {
  it("sends existing leads on connect, then new leads and every edit, without duplicates or test chats", async () => {
    const { project, secret } = await started();
    const first = await addLead(project.id, { name: "Арман", phone: "+77023367482", fields: { service: "Haircut" } });
    await addLead(project.id, { name: "Test person", test: true });
    const g = fakeGoogle(secret);
    await connectSheets(project.id, URL_OK);
    await drain();
    const sheet = g.app.sheets.get("Заявки SlotFlow")!;
    expect(sheet.cells).toHaveLength(2); // header + the one real lead
    expect(sheet.cells[1]).toEqual([first, expect.stringMatching(/^\d{4}-\d\d-\d\d \d\d:\d\d$/), "Арман", "+77023367482", "Стрижка", "Новая", "Telegram", "service: Haircut"]);

    // a new lead created by the bot's save_lead tool
    const second = await addLead(project.id, { name: "Aigerim", phone: "+77012345678" });
    const { queueSheetSync } = await import("@/server/integrations/google-sheets");
    await queueSheetSync(project.id, second);
    await drain();
    expect(sheet.cells).toHaveLength(3);

    // the owner edits the lead in the dashboard: the same row changes
    await sql`UPDATE leads SET name = 'Арман Муратов', status = 'won' WHERE id = ${first}`;
    await queueSheetSync(project.id, first);
    await queueSheetSync(project.id, first); // quick double edit: one job is enough
    await drain();
    expect(sheet.cells).toHaveLength(3);
    expect(sheet.cells[1][2]).toBe("Арман Муратов");
    expect(sheet.cells[1][5]).toBe("Успешно");
    const info = (await sheetsInfo(project.id)) as { synced_count: number; last_sync_at: string | null };
    expect(info.last_sync_at).not.toBeNull();
    expect(info.synced_count).toBeGreaterThanOrEqual(3);
  });

  it("a real customer chat ends up as a row, and a later dashboard-style edit changes that row", async () => {
    captureTelegram();
    const { project, channel } = await makeProject();
    await startSheets(project.id);
    const secret = decrypt((await sql`SELECT secret FROM google_sheets WHERE project_id = ${project.id}`)[0].secret as string);
    const g = fakeGoogle(secret);
    await connectSheets(project.id, URL_OK);
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(990001, "Меня зовут Айгерим, мой номер +7 701 234 56 78"));
    await drain();
    const sheet = g.app.sheets.get("Заявки SlotFlow")!;
    expect(sheet.cells).toHaveLength(2);
    expect(sheet.cells[1][2]).toBe("Айгерим");
    expect(sheet.cells[1][3]).toBe("+77012345678");
    expect(sheet.cells[1][6]).toBe("Telegram");
  });

  it("keeps the error visible and retries when Google is unreachable", async () => {
    const { project, secret } = await started();
    const g = fakeGoogle(secret);
    await connectSheets(project.id, URL_OK);
    const id = await addLead(project.id);
    setSheetsFetch(async () => new Response("Service Unavailable", { status: 503 }));
    await expect(syncLeadToSheet({ projectId: project.id, leadId: id })).rejects.toThrow();
    expect(((await sheetsInfo(project.id)) as { last_error: string }).last_error).toMatch(/sheets_/);
    // Google is back: the next attempt clears the error
    const back = fakeGoogle(secret);
    void g;
    await syncLeadToSheet({ projectId: project.id, leadId: id });
    expect(((await sheetsInfo(project.id)) as { last_error: string | null }).last_error).toBeNull();
    expect(back.app.sheets.get("Заявки SlotFlow")!.cells.length).toBeGreaterThan(0);
  });

  it("does nothing when nothing is connected, and resend rewrites rows instead of duplicating them", async () => {
    const { project, secret } = await started();
    const id = await addLead(project.id);
    const { queueSheetSync } = await import("@/server/integrations/google-sheets");
    await queueSheetSync(project.id, id); // started but not connected yet
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'sheets.sync'`).toHaveLength(0);
    const g = fakeGoogle(secret);
    await connectSheets(project.id, URL_OK);
    await drain();
    await resyncSheets(project.id);
    await drain();
    expect(g.app.sheets.get("Заявки SlotFlow")!.cells).toHaveLength(2);
    expect(await checkSheets(project.id)).toEqual({ ok: true, error: null });
    await disconnectSheets(project.id);
    expect(await sheetsInfo(project.id)).toEqual({ enabled: false });
    await queueSheetSync(project.id, id);
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'sheets.sync' AND status = 'pending'`).toHaveLength(0);
  });

  it("builds rows in the project's time zone and language", () => {
    const row = buildSheetRow({ id: "x", created_at: new Date("2026-12-10T22:30:00Z"), name: null, phone: null, request: null, status: "in_progress", fields: null, channel: "whatsapp_qr" }, "Asia/Almaty", "en");
    expect(row).toEqual(["x", "2026-12-11 03:30", "", "", "", "In progress", "WhatsApp", ""]);
  });
});
