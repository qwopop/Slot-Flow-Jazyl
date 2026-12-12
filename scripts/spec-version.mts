/**
 * Prints each spec's declared version and the content hash to record in docs/specs/CHANGELOG.md (#165).
 *   npm run specs:version         print versions and hashes
 *   npm run specs:version -- --check   exit 1 when a spec is out of step with the changelog (the same check `npm test` runs)
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkSpecVersions, declaredVersion, SPECS, specHash } from "./lib/spec-versions";

const dir = fileURLToPath(new URL("../docs/specs", import.meta.url));
for (const s of SPECS) {
  const text = readFileSync(`${dir}/${s.file}`, "utf8");
  console.log(`${s.name.padEnd(13)} ${String(declaredVersion(text, s.kind)).padEnd(8)} hash ${specHash(text, s.kind)}`);
}
if (process.argv.includes("--check")) {
  const problems = checkSpecVersions(dir);
  for (const p of problems) console.error(`\n- ${p}`);
  if (problems.length) process.exit(1);
  console.log("\nspec versions are in step with CHANGELOG.md");
}
