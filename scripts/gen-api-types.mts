/**
 * Generates TypeScript types from docs/specs/openapi.yaml into src/lib/api-types.ts.
 *   npm run api:types         regenerate the file
 *   npm run api:check         fail (exit 1) when the committed file is stale  — used by CI
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import openapiTS, { astToString } from "openapi-typescript";

const root = process.cwd();
const specPath = join(root, "docs/specs/openapi.yaml");
const outPath = join(root, "src/lib/api-types.ts");
const header = "/* Generated from docs/specs/openapi.yaml by `npm run api:types`. Do not edit by hand. */\n\n";

const ast = await openapiTS(new URL(`file://${specPath}`));
const generated = header + astToString(ast);

if (process.argv.includes("--check")) {
  const current = existsSync(outPath) ? readFileSync(outPath, "utf8") : "";
  if (current !== generated) {
    console.error("src/lib/api-types.ts is out of date with docs/specs/openapi.yaml. Run `npm run api:types` and commit the result.");
    process.exit(1);
  }
  console.log("api types are up to date");
} else {
  writeFileSync(outPath, generated);
  console.log(`wrote ${outPath}`);
}
