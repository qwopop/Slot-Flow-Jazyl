/** npm run docs:data-model [-- --check]: write / verify docs/specs/DATA_MODEL.md from the migrated database. */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { closeSql, sql } from "../src/server/db";
import { renderDataModel } from "./lib/data-model";

const outPath = join(process.cwd(), "docs/specs/DATA_MODEL.md");
const text = await renderDataModel(sql as never);
if (process.argv.includes("--check")) {
  const current = existsSync(outPath) ? readFileSync(outPath, "utf8") : "";
  await closeSql();
  if (current !== text) {
    console.error("docs/specs/DATA_MODEL.md is out of date. Run `npm run db:migrate && npm run docs:data-model` and commit the result.");
    process.exit(1);
  }
  console.log("data model doc is up to date");
} else {
  writeFileSync(outPath, text);
  await closeSql();
  console.log(`wrote ${outPath}`);
}
