import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as v1Get } from "@/app/api/v1/[...path]/route";
import { dispatchAdmin } from "@/server/admin-api";
import { buildCsv, csvCell } from "@/server/csv";
import { closeSql, sql } from "@/server/db";
import { getProject } from "@/server/projects";
import { makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);

async function addLead(projectId: string, name: string, request: string) {
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${name}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel) VALUES (${projectId}, ${cu.id}, 'telegram') RETURNING id`;
  await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, status, created_at)
    VALUES (${projectId}, ${cv.id}, ${cu.id}, ${name}, '+77779945682', ${request}, 'won', '2026-12-10T12:24:34Z')`;
}

async function exportCsv(projectId: string) {
  const p = (await getProject(projectId))!;
  return (await dispatchAdmin(new Request("http://x/api/admin/leads/export.csv"), p, ["leads", "export.csv"])) as Response;
}

const v1 = (token: string | null, path: string) =>
  v1Get(new Request(`http://x/api/v1/${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }), { params: Promise.resolve({ path: path.split("/") }) } as never);

describe("csvCell", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("never lets customer text become a spreadsheet formula", () => {
    for (const v of ["=1+1", "+7 777", "-2", "@SUM(A1)", "\tx", "\rx"]) expect(csvCell(v).replace(/^"/, "")).toMatch(/^'/);
    expect(csvCell('=HYPERLINK("http://evil")')).toBe(`"'=HYPERLINK(""http://evil"")"`);
  });

  it("starts with a byte-order mark so Excel reads Cyrillic, and ends rows with CRLF", () => {
    expect(buildCsv(["a", "b"], [["1", "2"]])).toBe("\uFEFFa,b\r\n1,2\r\n");
  });
});

describe("GET leads/export.csv", () => {
  it("downloads the owner's leads with readable headers, status and local time", async () => {
    const { project } = await makeProject(); // Russian UI, Asia/Almaty (UTC+5)
    await addLead(project.id, "Алмат, Co", "=cmd|' /C calc'!A0");
    const res = await exportCsv(project.id);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="leads.csv"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const [header, row] = text.replace(/^\uFEFF/, "").split("\r\n");
    expect(header).toBe("Дата,Имя,Телефон,Запрос,Статус,Канал");
    expect(row).toContain("2026-12-10 17:24"); // 12:24 UTC shown in Almaty time
    expect(row).toContain('"Алмат, Co"');
    expect(row).toContain("'+77779945682"); // a phone stays text, never a number or formula
    expect(row).toContain("'=cmd"); // formula neutralised
    expect(row).toContain("Успешно");
    expect(row).toContain("Telegram");
  });

  it("returns only the header row when there are no leads", async () => {
    const { project } = await makeProject();
    const bytes = new Uint8Array(await (await exportCsv(project.id)).arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 byte-order mark (Response.text() hides it)
    expect(new TextDecoder().decode(bytes)).toBe("Дата,Имя,Телефон,Запрос,Статус,Канал\r\n");
  });

  it("is owner-only on /api/v1: no token is refused and each token sees only its own bot's leads", async () => {
    const a = await makeProject();
    const b = await makeProject();
    await addLead(a.project.id, "Lead of A", "x");
    await addLead(b.project.id, "Lead of B", "y");
    expect((await v1(null, "leads/export.csv")).status).toBe(401);
    expect((await v1("wrong-token", "leads/export.csv")).status).toBe(401);
    const res = await v1(a.token, "leads/export.csv");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("Lead of A");
    expect(text).not.toContain("Lead of B");
  });
});
