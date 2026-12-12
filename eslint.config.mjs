import { readFileSync } from "node:fs";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Complexity ratchet: 15 for everything; files that were already above it are frozen at their current level
// (eslint-complexity-baseline.json, regenerated with `npm run lint:baseline` after a refactor).
const CEILING = 15;
const baseline = JSON.parse(readFileSync(new URL("./eslint-complexity-baseline.json", import.meta.url), "utf8"));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "load-test/k6/**", // k6 runtime globals (__ENV, open); the math lives in load-test/lib and is tested
  ]),
  { files: ["src/**/*.{ts,tsx}"], rules: { complexity: ["error", CEILING] } },
  ...Object.entries(baseline).map(([file, max]) => ({ files: [file], rules: { complexity: ["error", max] } })),
]);

export default eslintConfig;
