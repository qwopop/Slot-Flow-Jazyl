import { readFileSync } from "node:fs";
import { join } from "node:path";

export const seed: { token: string; widgetKey: string } = JSON.parse(readFileSync(join(__dirname, ".seed.json"), "utf8"));
