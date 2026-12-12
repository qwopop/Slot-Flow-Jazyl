import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkSpecVersions, declaredVersion, parseChangelog, specHash } from "../scripts/lib/spec-versions";

const real = resolve(__dirname, "../docs/specs");
let tmp: string | null = null;
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});

/** A tiny spec folder: PRD.md, ARCHITECTURE.md and openapi.yaml, with a changelog that matches them (or not). */
function folder(over: { prd?: string; changelog?: (hashes: Record<string, string>) => string } = {}) {
  tmp = mkdtempSync(join(tmpdir(), "specs-"));
  const prd = over.prd ?? "# PRD\n\nVersion: 1.0.0\n\nThe bot answers in 40 seconds.\n";
  const arch = "# Architecture\n\nVersion: 1.0.0\n\nOne web app and one worker.\n";
  const api = "openapi: 3.1.0\ninfo:\n  title: T\n  version: 1.0.0\npaths: {}\n";
  mkdirSync(tmp, { recursive: true });
  writeFileSync(join(tmp, "PRD.md"), prd);
  writeFileSync(join(tmp, "ARCHITECTURE.md"), arch);
  writeFileSync(join(tmp, "openapi.yaml"), api);
  const hashes = { PRD: specHash(prd, "md"), ARCHITECTURE: specHash(arch, "md"), OpenAPI: specHash(api, "yaml") };
  const table = (h: Record<string, string>) =>
    ["| Spec | Version | Date | Ref | Change | Hash |", "|---|---|---|---|---|---|", ...Object.entries(h).map(([k, v]) => `| ${k} | 1.0.0 | 2026-12-12 | #165 | baseline | \`${v}\` |`)].join("\n");
  writeFileSync(join(tmp, "CHANGELOG.md"), `# Changelog\n\n${over.changelog ? over.changelog(hashes) : table(hashes)}\n`);
  return tmp;
}

describe("spec versions", () => {
  it("reads the declared version of a markdown spec and of the OpenAPI file", () => {
    expect(declaredVersion("# PRD\n\nVersion: 2.3.1\n", "md")).toBe("2.3.1");
    expect(declaredVersion("openapi: 3.1.0\ninfo:\n  title: T\n  version: 0.4.0\n", "yaml")).toBe("0.4.0");
    expect(declaredVersion("# PRD\n\nno version here\n", "md")).toBeNull();
  });

  it("hashes the content without the version line, so a bump alone does not change it but any other edit does", () => {
    const a = "# PRD\n\nVersion: 1.0.0\n\nText.\n";
    expect(specHash(a.replace("1.0.0", "1.0.1"), "md")).toBe(specHash(a, "md"));
    expect(specHash(a.replace("Text.", "More text."), "md")).not.toBe(specHash(a, "md"));
  });

  it("parses the changelog table", () => {
    const rows = parseChangelog("| Spec | Version | Date | Ref | Change | Hash |\n|---|---|---|---|---|---|\n| PRD | 1.0.0 | 2026-12-12 | #165 | baseline | `abc123` |\n");
    expect(rows).toEqual([{ spec: "PRD", version: "1.0.0", date: "2026-12-12", ref: "#165", change: "baseline", hash: "abc123" }]);
  });

  it("passes when every spec matches the version and hash recorded in the changelog", () => {
    expect(checkSpecVersions(folder())).toEqual([]);
  });

  it("fails when a spec changed without a new version, and says what to do", () => {
    const dir = folder();
    writeFileSync(join(dir, "PRD.md"), "# PRD\n\nVersion: 1.0.0\n\nThe bot answers in 10 seconds.\n"); // edited, version untouched
    const problems = checkSpecVersions(dir);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("PRD.md changed since 1.0.0");
    expect(problems[0]).toContain("bump the version");
    expect(problems[0]).toContain("CHANGELOG.md");
    expect(problems[0]).toContain(specHash("# PRD\n\nVersion: 1.0.0\n\nThe bot answers in 10 seconds.\n", "md")); // the hash to record
  });

  it("fails when the version was bumped but the changelog has no row for it", () => {
    const dir = folder();
    writeFileSync(join(dir, "PRD.md"), "# PRD\n\nVersion: 1.1.0\n\nThe bot answers in 10 seconds.\n");
    const problems = checkSpecVersions(dir);
    expect(problems.join("\n")).toContain("declares 1.1.0");
    expect(problems.join("\n")).toContain("latest changelog row is 1.0.0");
  });

  it("passes after a proper bump: new version, new changelog row with the new hash", () => {
    const text = "# PRD\n\nVersion: 1.1.0\n\nThe bot answers in 10 seconds.\n";
    const dir = folder({ prd: text, changelog: (h) => [`| PRD | 1.0.0 | 2026-12-11 | #1 | first | \`old\` |`, `| PRD | 1.1.0 | 2026-12-12 | #2 | faster | \`${h.PRD}\` |`, `| ARCHITECTURE | 1.0.0 | 2026-12-12 | #1 | baseline | \`${h.ARCHITECTURE}\` |`, `| OpenAPI | 1.0.0 | 2026-12-12 | #1 | baseline | \`${h.OpenAPI}\` |`].join("\n") });
    const header = "| Spec | Version | Date | Ref | Change | Hash |\n|---|---|---|---|---|---|\n";
    writeFileSync(join(dir, "CHANGELOG.md"), `# Changelog\n\n${header}${readFileSync(join(dir, "CHANGELOG.md"), "utf8").split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Spec")).join("\n")}\n`);
    expect(checkSpecVersions(dir)).toEqual([]);
  });

  it("a spec with no changelog row at all is a problem", () => {
    const dir = folder({ changelog: (h) => `| Spec | Version | Date | Ref | Change | Hash |\n|---|---|---|---|---|---|\n| PRD | 1.0.0 | 2026-12-12 | #165 | baseline | \`${h.PRD}\` |` });
    expect(checkSpecVersions(dir).join("\n")).toContain("no changelog row for ARCHITECTURE");
  });
});

describe("the real specs in docs/specs", () => {
  it("every spec is at the version and hash recorded in CHANGELOG.md", () => {
    expect(checkSpecVersions(real)).toEqual([]);
  });

  it("DATA_MODEL.md declares the latest migration as its schema version", () => {
    const migrations = readdirSync(resolve(__dirname, "../db/migrations")).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    const latest = migrations[migrations.length - 1];
    expect(readFileSync(join(real, "DATA_MODEL.md"), "utf8")).toContain(`Schema version: ${latest.split("_")[0]} (latest migration \`${latest}\`)`);
  });
});
