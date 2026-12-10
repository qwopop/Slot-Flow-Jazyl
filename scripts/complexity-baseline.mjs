// Records, per file, the highest cyclomatic complexity of any function. New code must stay at or below
// CEILING; files that are already above it may not get worse (the ratchet). Run after a refactor to lower the numbers:
//   npm run lint:baseline
import { ESLint } from "eslint";
import { writeFileSync } from "node:fs";
import { relative } from "node:path";

export const CEILING = 15;
const eslint = new ESLint({ overrideConfigFile: "eslint.config.mjs", overrideConfig: [{ rules: { complexity: ["warn", CEILING] } }] });
const results = await eslint.lintFiles(["src/**/*.{ts,tsx}"]);
const baseline = {};
for (const r of results) {
  for (const m of r.messages) {
    if (m.ruleId !== "complexity") continue;
    const n = Number(/complexity of (\d+)/.exec(m.message)?.[1]);
    const file = relative(process.cwd(), r.filePath).replaceAll("\\", "/");
    baseline[file] = Math.max(baseline[file] ?? 0, n);
  }
}
const sorted = Object.fromEntries(Object.entries(baseline).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync("eslint-complexity-baseline.json", JSON.stringify(sorted, null, 2) + "\n");
console.log(`${Object.keys(sorted).length} files above ${CEILING} are frozen at their current level; everything else is capped at ${CEILING}.`);
