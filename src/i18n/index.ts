import type { Locale } from "./config";
import { en, type Dict } from "./dictionaries/en";
import { kk } from "./dictionaries/kk";
import { ru } from "./dictionaries/ru";

export const dictionaries: Record<Locale, Dict> = { en, kk, ru };

export function getDict(locale: Locale): Dict {
  return dictionaries[locale];
}

/** Replace {name} placeholders. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export type { Dict };
