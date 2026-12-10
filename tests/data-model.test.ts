import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sql } from "../src/server/db";
import { renderDataModel } from "../scripts/lib/data-model";

describe("docs/specs/DATA_MODEL.md", () => {
  it("matches the real database schema (run `npm run docs:data-model` after a migration)", async () => {
    const fresh = await renderDataModel(sql as unknown as Parameters<typeof renderDataModel>[0]);
    const committed = readFileSync("docs/specs/DATA_MODEL.md", "utf8");
    expect(committed).toBe(fresh);
  });

  it("describes every table", async () => {
    const tables = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
    const doc = readFileSync("docs/specs/DATA_MODEL.md", "utf8");
    for (const t of tables) expect(doc).toContain(`### ${t.table_name}\n`);
  });
});
