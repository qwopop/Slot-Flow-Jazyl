import JSZip from "jszip";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { dispatchAdmin } from "@/server/admin-api";
import { closeSql, sql } from "@/server/db";
import { getProject } from "@/server/projects";
import { excelSerial } from "@/server/xlsx";
import { makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);

async function exportXlsx() {
  const { project } = await makeProject(); // ui language: Russian, time zone Asia/Almaty (UTC+5)
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${project.id}, 'telegram', 'x1') RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel) VALUES (${project.id}, ${cu.id}, 'telegram') RETURNING id`;
  await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, status, fields, created_at)
    VALUES (${project.id}, ${cv.id}, ${cu.id}, 'Алмат <Нуржанов> & Co', '+77779945682', '=HYPERLINK("http://evil")', 'won', '{"service":"Борода"}'::jsonb, '2026-12-10T12:24:34Z')`;
  const p = (await getProject(project.id))!;
  const res = (await dispatchAdmin(new Request("http://x/api/admin/leads/export"), p, ["leads", "export"])) as Response;
  const zip = await JSZip.loadAsync(await res.arrayBuffer());
  return { res, zip, sheet: await zip.file("xl/worksheets/sheet1.xml")!.async("string") };
}

describe("leads export (Excel file)", () => {
  it("is a real .xlsx with the right headers, readable words and a real date", async () => {
    const { res, zip, sheet } = await exportXlsx();
    expect(res.headers.get("content-type")).toContain("spreadsheetml.sheet");
    expect(res.headers.get("content-disposition")).toContain("leads.xlsx");
    expect(Object.keys(zip.files).sort()).toEqual(["[Content_Types].xml", "_rels/", "xl/", "xl/_rels/", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/", "xl/worksheets/sheet1.xml", "_rels/.rels"].sort());
    for (const h of ["Дата", "Имя", "Телефон", "Запрос", "Статус", "Канал", "Детали"]) expect(sheet).toContain(`>${h}<`);
    expect(sheet).not.toContain(">created_at<");
    expect(sheet).toContain("Успешно"); // status in words, not "won"
    expect(sheet).toContain("Telegram");
    expect(sheet).toContain("service: Борода"); // details are readable, not "{}" JSON
    expect(sheet).toContain(`<v>${excelSerial(2026, 12, 10, 17, 24)}</v>`); // 12:24 UTC = 17:24 in Almaty
    expect(sheet).toContain('<pane ySplit="1"'); // header stays visible while scrolling
    expect(sheet).toContain("<autoFilter");
    expect(await zip.file("xl/workbook.xml")!.async("string")).toContain("Заявки SlotFlow");
  });

  it("keeps phones as text and never turns customer text into a formula or broken XML", async () => {
    const { sheet } = await exportXlsx();
    expect(sheet).toContain(">+77779945682<"); // text cell, "+" kept
    expect(sheet).toContain("Алмат &lt;Нуржанов&gt; &amp; Co"); // escaped
    expect(sheet).toContain("=HYPERLINK(&quot;http://evil&quot;)"); // stored as inline text
    expect(sheet).not.toMatch(/<f>/); // no formula cells at all
  });
});
