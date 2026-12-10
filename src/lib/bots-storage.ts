"use client";

export interface SavedBot {
  token: string;
  name: string;
  createdAt: string;
}

const KEY = "sf_bots";

export function loadBots(): SavedBot[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((b) => typeof b?.token === "string") : [];
  } catch {
    return [];
  }
}

export function saveBot(bot: SavedBot) {
  const list = loadBots().filter((b) => b.token !== bot.token);
  list.unshift(bot);
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
}

export function replaceToken(oldToken: string, newToken: string) {
  const list = loadBots().map((b) => (b.token === oldToken ? { ...b, token: newToken } : b));
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function updateBotName(token: string, name: string) {
  const list = loadBots().map((b) => (b.token === token ? { ...b, name } : b));
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function forgetBot(token: string) {
  localStorage.setItem(KEY, JSON.stringify(loadBots().filter((b) => b.token !== token)));
}

export function adminUrl(locale: string, token: string) {
  return `${window.location.origin}/${locale}/bot/${token}`;
}
