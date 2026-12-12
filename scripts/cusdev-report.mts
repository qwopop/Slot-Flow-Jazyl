/**
 * Scores docs/product/cusdev-log.md against the kill / pivot gate (#70, #71):  npm run cusdev:report [-- path/to/log.md]
 * Exit code 1 when an entry cannot be read, so a malformed log is noticed before it feeds the synthesis.
 */
import { readFileSync } from "node:fs";
import { REQUIRED_INTERVIEWS, assess, parseLog } from "./lib/cusdev";

const path = process.argv[2] ?? "docs/product/cusdev-log.md";
const { entries, problems } = parseLog(readFileSync(path, "utf8"));
const r = assess(entries);
console.log(`${path}: ${r.counted} of ${REQUIRED_INTERVIEWS} required interviews counted (${r.excluded} excluded: friends, family or classmates)\n`);
for (const s of r.signals) console.log(`${s.name.padEnd(20)} ${String(s.count).padStart(3)}   ${s.verdict.toUpperCase().padEnd(8)} ${s.rule}`);
if (!r.enough) console.log(`\nVerdicts stay PENDING until ${REQUIRED_INTERVIEWS} stranger interviews are logged.`);
console.log("Margin gate: needs pilot cost data, not interviews (see unit-economics.md).");
if (problems.length) {
  console.log(`\n${problems.length} entr${problems.length === 1 ? "y" : "ies"} could not be read and ${problems.length === 1 ? "is" : "are"} not counted:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exitCode = 1;
}
