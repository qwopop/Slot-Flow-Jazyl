// Bundles the worker and the migration runner into dist/ so the worker image starts with plain `node`
// (no tsx, no TypeScript at runtime). Production dependencies stay external and come from node_modules;
// everything else (our own code, dev-only helpers such as dotenv) is bundled in.
import { build } from "esbuild";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const external = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.optionalDependencies ?? {})];

const common = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: true,
  external,
  tsconfig: "tsconfig.json",
  logLevel: "warning",
  // Bundled CommonJS helpers may call require(); give the ESM output one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
};

// The worker image leaves Next.js and React out of node_modules (see Dockerfile); fail loudly if the worker starts importing them.
const forbidden = /^(next|react|react-dom)(\/|$)/;
for (const [entry, outfile] of [["src/worker/index.ts", "dist/worker.mjs"], ["scripts/migrate.ts", "dist/migrate.mjs"], ["orchestrator/oncall-cli.ts", "dist/oncall.mjs"]]) {
  const { metafile } = await build({ ...common, entryPoints: [entry], outfile, metafile: true });
  const bad = Object.entries(metafile.inputs).flatMap(([file, v]) => v.imports.filter((i) => forbidden.test(i.path)).map((i) => `${file} imports ${i.path}`));
  if (bad.length) {
    console.error(`${entry} must not depend on Next.js or React:\n  ${bad.join("\n  ")}`);
    process.exit(1);
  }
}
console.log("built dist/worker.mjs, dist/migrate.mjs and dist/oncall.mjs");
