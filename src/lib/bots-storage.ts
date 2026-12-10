"use client";

export interface SavedBot {
  token: string;
  name: string;
  createdAt: string;
}

export const BOTS_KEY = "sf_bots";
export const BOTS_EVENT = "sf-bots-changed";
const KEY = BOTS_KEY;

export function parseBots(raw: string): SavedBot[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((b) => typeof b?.token === "string") : [];
  } catch {
    return [];
  }
}

export function loadBots(): SavedBot[] {
  return parseBots(localStorage.getItem(KEY) || "[]");
}

function write(list: SavedBot[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(BOTS_EVENT));
}

export function saveBot(bot: SavedBot) {
  const list = loadBots().filter((b) => b.token !== bot.token);
  list.unshift(bot);
  write(list.slice(0, 50));
}

export function replaceToken(oldToken: string, newToken: string) {
  const list = loadBots().map((b) => (b.token === oldToken ? { ...b, token: newToken } : b));
  write(list);
}

export function updateBotName(token: string, name: string) {
  const list = loadBots().map((b) => (b.token === token ? { ...b, name } : b));
  write(list);
}

export function forgetBot(token: string) {
  write(loadBots().filter((b) => b.token !== token));
}

export function adminUrl(locale: string, token: string) {
  return `${window.location.origin}/${locale}/bot/${token}`;
}
