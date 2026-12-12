import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Versioned specs (#165). Each spec declares a version; docs/specs/CHANGELOG.md records, per spec, every version with a
 * content hash of its latest one. A spec edited without a new version and a changelog row fails `npm test`.
 */
export type Kind = "md" | "yaml";
export interface SpecDef {
  name: string;
  file: string;
  kind: Kind;
}

/** DATA_MODEL.md is generated from the schema and guarded by its own test; its version is the latest migration. */
export const SPECS: SpecDef[] = [
  { name: "PRD", file: "PRD.md", kind: "md" },
  { name: "ARCHITECTURE", file: "ARCHITECTURE.md", kind: "md" },
  { name: "OpenAPI", file: "openapi.yaml", kind: "yaml" },
];

const VERSION_LINE: Record<Kind, RegExp> = {
  md: /^Version: (\S+)[ \t]*$/m,
  yaml: /^ {2}version: (\S+)[ \t]*$/m, // the one in the `info:` block at the top
};

export function declaredVersion(text: string, kind: Kind): string | null {
  return text.match(VERSION_LINE[kind])?.[1] ?? null;
}

/** SHA-256 of the file without its version line, so bumping the version alone does not change the hash. */
export function specHash(text: string, kind: Kind): string {
  return createHash("sha256").update(text.replace(VERSION_LINE[kind], "")).digest("hex").slice(0, 16);
}

export interface Row {
  spec: string;
  version: string;
  date: string;
  ref: string;
  change: string;
  hash: string;
}

export function parseChangelog(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("|")) continue;
    const c = line.split("|").slice(1, -1).map((x) => x.trim());
    if (c.length < 6 || c[0] === "Spec" || /^-+$/.test(c[0])) continue;
    rows.push({ spec: c[0], version: c[1], date: c[2], ref: c[3], change: c[4], hash: c[5].replace(/`/g, "") });
  }
  return rows;
}

const semver = (v: string) => v.split(".").map((n) => Number(n) || 0);
function newer(a: string, b: string): boolean {
  const x = semver(a);
  const y = semver(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Problems found in a specs folder; an empty list means every spec is at the version and content the changelog records. */
export function checkSpecVersions(dir: string): string[] {
  const problems: string[] = [];
  const clFile = join(dir, "CHANGELOG.md");
  if (!existsSync(clFile)) return [`${clFile} is missing`];
  const rows = parseChangelog(readFileSync(clFile, "utf8"));
  for (const spec of SPECS) {
    const path = join(dir, spec.file);
    const text = readFileSync(path, "utf8");
    const declared = declaredVersion(text, spec.kind);
    const mine = rows.filter((r) => r.spec === spec.name);
    if (!declared) {
      problems.push(`${spec.file} declares no version: add ${spec.kind === "md" ? "a `Version: 1.0.0` line under the title" : "`version:` in the `info:` block"}`);
      continue;
    }
    if (!mine.length) {
      problems.push(`no changelog row for ${spec.name}: add a row to CHANGELOG.md for ${spec.file} ${declared} with hash \`${specHash(text, spec.kind)}\``);
      continue;
    }
    const latest = mine.reduce((a, b) => (newer(b.version, a.version) ? b : a));
    if (latest.version !== declared) {
      problems.push(`${spec.file} declares ${declared} but the latest changelog row is ${latest.version}: add a row for ${declared} to CHANGELOG.md with hash \`${specHash(text, spec.kind)}\``);
      continue;
    }
    const hash = specHash(text, spec.kind);
    if (hash !== latest.hash) {
      problems.push(`${spec.file} changed since ${declared}: bump the version (patch for a clarification, minor for a new requirement or endpoint, major for a breaking change), then add a row to CHANGELOG.md with hash \`${hash}\``);
    }
  }
  return problems;
}
