"use client";

import { useMemo, useSyncExternalStore } from "react";
import { BOTS_EVENT, BOTS_KEY, parseBots, type SavedBot } from "./bots-storage";

const noop = () => () => {};

/** Current location.hash ("" on the server). */
export function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("hashchange", cb);
      return () => window.removeEventListener("hashchange", cb);
    },
    () => window.location.hash,
    () => "",
  );
}

/** A static browser-only value (e.g. time zone, query string); `fallback` during SSR. */
export function useBrowserValue(get: () => string, fallback: string): string {
  return useSyncExternalStore(noop, get, () => fallback);
}

/** Bots saved in this browser; null until hydrated. Updates on changes from this or other tabs. */
export function useSavedBots(): SavedBot[] | null {
  const raw = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      window.addEventListener(BOTS_EVENT, cb);
      return () => {
        window.removeEventListener("storage", cb);
        window.removeEventListener(BOTS_EVENT, cb);
      };
    },
    () => localStorage.getItem(BOTS_KEY) ?? "[]",
    () => null,
  );
  return useMemo(() => (raw === null ? null : parseBots(raw)), [raw]);
}
