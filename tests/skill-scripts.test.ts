import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SKILLS = join(process.cwd(), ".agents/skills");
const CHANNEL = join(SKILLS, "add-channel/scripts/check-channel.mjs");
const INTEGRATION = join(SKILLS, "add-integration/scripts/check-integration.mjs");

function run(script: string, args: string[]) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const copies: string[] = [];
/** A copy of the files the scripts read, so a test can break one wiring line. */
function repoCopy(): string {
  const dir = mkdtempSync(join(tmpdir(), "skill-scripts-"));
  copies.push(dir);
  for (const d of ["src", "db", "tests"]) cpSync(join(process.cwd(), d), join(dir, d), { recursive: true });
  cpSync(join(process.cwd(), "docs/specs"), join(dir, "docs/specs"), { recursive: true });
  cpSync(join(process.cwd(), "scripts/lib"), join(dir, "scripts/lib"), { recursive: true });
  return dir;
}
function edit(dir: string, file: string, from: string | RegExp, to: string) {
  const p = join(dir, file);
  const before = readFileSync(p, "utf8");
  const after = before.replace(from, to);
  expect(after, `${file} should contain the text to break`).not.toBe(before);
  writeFileSync(p, after);
}
afterAll(() => {
  for (const d of copies) rmSync(d, { recursive: true, force: true });
});

describe("add-channel/check-channel.mjs", () => {
  it("passes for the real viber channel", () => {
    const r = run(CHANNEL, ["viber"]);
    expect(r.out).toContain("viber");
    expect(r.code).toBe(0);
  });

  it("fails and names every missing item for an unknown channel", () => {
    const r = run(CHANNEL, ["signalx"]);
    expect(r.code).toBe(1);
    for (const item of ["ChannelType", "channels_type_check", "adapterFor", "openapi", "test file"]) {
      expect(r.out).toContain(item);
    }
  });

  it("notices when one label map forgets the channel", () => {
    const dir = repoCopy();
    edit(dir, "src/components/dashboard/BookingsTab.tsx", /, viber: "Viber"/, "");
    const r = run(CHANNEL, ["viber", "--root", dir]);
    expect(r.code).toBe(1);
    const missing = r.out.split("\n").filter((l) => l.startsWith("MISSING"));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain("BookingsTab");
  });

  it("notices when the adapter is not registered", () => {
    const dir = repoCopy();
    edit(dir, "src/server/channels/index.ts", /if \(type === "viber"\) return viberAdapter;\n/, "");
    const r = run(CHANNEL, ["viber", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("adapterFor");
  });

  it("finds tests in a shared file with --test", () => {
    expect(run(CHANNEL, ["instagram"]).code).toBe(1);
    const r = run(CHANNEL, ["instagram", "--test", "meta-messaging"]);
    expect(r.code, r.out).toBe(0);
  });

  it("passes for every channel that has all four label maps", () => {
    for (const t of ["telegram", "whatsapp", "whatsapp_qr", "viber"]) expect(run(CHANNEL, [t]).code, t).toBe(0);
  });

  it("finds web and email named in every label map", () => {
    const email = run(CHANNEL, ["email"]);
    expect(email.code, email.out).toBe(0);
    const labelGaps = run(CHANNEL, ["web"]).out.split("\n").filter((l) => l.startsWith("MISSING") && l.includes("label map"));
    expect(labelGaps).toEqual([]);
  });

  it("rejects a missing or malformed name", () => {
    expect(run(CHANNEL, []).code).toBe(2);
    expect(run(CHANNEL, ["Bad Name"]).code).toBe(2);
  });
});

describe("add-integration/check-integration.mjs", () => {
  it("passes for the real airtable integration", () => {
    const r = run(INTEGRATION, ["airtable"]);
    expect(r.out).toContain("airtable");
    expect(r.code).toBe(0);
  });

  it("passes for the integrations whose names differ, with overrides", () => {
    const sheets = run(INTEGRATION, ["google-sheets", "--job", "sheets.sync", "--panel", "SheetsPanel", "--queue", "queueSheetSync", "--dict", "sheets"]);
    expect(sheets.code, sheets.out).toBe(0);
    const amo = run(INTEGRATION, ["amocrm", "--job", "amo.sync", "--panel", "AmoPanel", "--queue", "queueAmoSync", "--errors", "amo"]);
    expect(amo.code, amo.out).toBe(0); // connects through POST .../connect
    const bitrix = run(INTEGRATION, ["bitrix24", "--job", "bitrix.sync", "--panel", "BitrixPanel", "--queue", "queueBitrixSync", "--dict", "bitrix"]);
    expect(bitrix.code, bitrix.out).toBe(0);
  });

  it("fails and names every missing item for an unknown integration", () => {
    const r = run(INTEGRATION, ["zohox"]);
    expect(r.code).toBe(1);
    for (const item of ["module file", "job type", "worker case", "leadChanged", "admin routes", "dashboard panel", "openapi", "PURPOSES", "test file"]) {
      expect(r.out).toContain(item);
    }
  });

  it("notices when the worker forgets the job", () => {
    const dir = repoCopy();
    edit(dir, "src/worker/run.ts", /case "airtable\.sync":/, 'case "airtable.other":');
    const r = run(INTEGRATION, ["airtable", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("worker case");
  });

  it("notices a table without a PURPOSES line and a language without strings", () => {
    const dir = repoCopy();
    edit(dir, "scripts/lib/data-model.ts", /  airtable_links: "[^"]*",\n/, "");
    edit(dir, "src/i18n/dictionaries/kk.ts", /airtable:/, "airtabel:");
    const r = run(INTEGRATION, ["airtable", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("PURPOSES");
    expect(r.out).toContain("kk");
    expect(r.out).not.toMatch(/\bru\b.*missing/);
  });

  it("rejects a missing or malformed name", () => {
    expect(run(INTEGRATION, []).code).toBe(2);
    expect(run(INTEGRATION, ["Bad Name"]).code).toBe(2);
  });
});
