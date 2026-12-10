/**
 * Fails (exit 1) when a translation is missing, empty, or has a different structure than English.
 * Runs before `next build` (see package.json). TypeScript already rejects missing keys; this also
 * checks array lengths, empty strings and placeholder consistency.
 */
import { dictionaries } from "../src/i18n";
import { locales } from "../src/i18n/config";

const errors: string[] = [];

function placeholders(s: string) {
  return (s.match(/\{\w+\}/g) || []).sort().join(",");
}

function walk(ref: unknown, other: unknown, path: string, loc: string) {
  if (typeof ref === "string") {
    if (typeof other !== "string") return errors.push(`${loc}: ${path} missing or not a string`);
    if (!other.trim()) errors.push(`${loc}: ${path} is empty`);
    if (placeholders(ref) !== placeholders(other)) errors.push(`${loc}: ${path} placeholders differ (${placeholders(ref)} vs ${placeholders(other)})`);
    return;
  }
  if (Array.isArray(ref)) {
    if (!Array.isArray(other)) return errors.push(`${loc}: ${path} is not an array`);
    if (ref.length !== other.length) errors.push(`${loc}: ${path} has ${other.length} items, English has ${ref.length}`);
    ref.forEach((r, i) => walk(r, other[i], `${path}[${i}]`, loc));
    return;
  }
  if (ref && typeof ref === "object") {
    if (!other || typeof other !== "object") return errors.push(`${loc}: ${path} missing`);
    for (const k of Object.keys(ref)) walk((ref as Record<string, unknown>)[k], (other as Record<string, unknown>)[k], path ? `${path}.${k}` : k, loc);
    for (const k of Object.keys(other)) if (!(k in (ref as object))) errors.push(`${loc}: ${path}.${k} is not in English`);
  }
}

for (const loc of locales) if (loc !== "en") walk(dictionaries.en, dictionaries[loc], "", loc);

if (errors.length) {
  console.error(`i18n check failed (${errors.length}):\n` + errors.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
console.log(`i18n check passed for ${locales.join(", ")}`);
