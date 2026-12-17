"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { ApiError, type AdminApi } from "@/lib/admin-client";

export interface ProjectInfo {
  project: {
    id: string;
    name: string;
    niche: string | null;
    description: string;
    ui_language: Locale;
    default_reply_language: string;
    timezone: string;
    model: string;
    prompt: string;
    business_info: Record<string, string>;
    tone: string;
    night_behavior: string;
    working_hours: Record<string, [string, string][]>;
    booking: { enabled: boolean; slot_minutes: number; days_ahead: number };
    followups: { enabled: boolean; delays_minutes: number[]; quiet_start: string; quiet_end: string };
    handoff: { keywords: string[]; on_unknown: boolean; on_complaint: boolean };
    status: "active" | "paused";
    ai_enabled: boolean;
    has_own_api_key: boolean;
    notify_code: string;
    calendar_feed_token: string;
    inactivity_warned_at: string | null;
    created_at: string;
  };
  usage: { used: number; quota: number | null };
  channels: { id: string; type: string; external_name: string | null; status: string; last_error: string | null; last_event_at: string | null }[];
  notification_destinations: { id: string; chat_id: string; title: string | null; created_at: string }[];
  counts: { needs_human: number; new_leads: number; unanswered: number };
  models: { id: string; label: string; free: boolean }[];
  notify_bot: { username: string; link: string } | null;
  llm_provider: string;
  default_model: string;
  kill_switch: boolean;
}

export interface Ctx {
  api: AdminApi;
  t: Dict;
  locale: Locale;
  token: string;
  info: ProjectInfo;
  reload: () => Promise<void>;
  go: (tab: string, extra?: string) => void;
}

export const DashCtx = createContext<Ctx | null>(null);
export function useDash() {
  const c = useContext(DashCtx);
  if (!c) throw new Error("no dashboard context");
  return c;
}

export function f(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

export function errorText(t: Dict, e: unknown): string {
  if (e instanceof ApiError) {
    const map = t.dash.errors as Record<string, string>;
    return map[e.code] || e.message || t.common.error;
  }
  return t.common.error;
}


export interface CursorPage<T> {
  items: T[];
  next_cursor: string | null;
}

function cursorPagePath(path: string, limit: number, cursor?: string | null) {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
}

export function appendUniqueById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const next = [...current];
  const seen = new Set(current.map((item) => item.id));
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  return next;
}

/** Load an owner list in cursor pages; stale responses are ignored when filters/search change. */
interface CursorLoadState<T> {
  path: string;
  data: T[] | null;
  nextCursor: string | null;
  error: unknown;
  moreError: unknown;
  loading: boolean;
  loadingMore: boolean;
}

/** Load an owner list in cursor pages; stale responses are ignored when filters/search change. */
export function useCursorLoad<T extends { id: string }>(path: string, pageSize: number) {
  const { api } = useDash();
  const [state, setState] = useState<CursorLoadState<T>>({
    path,
    data: null,
    nextCursor: null,
    error: null,
    moreError: null,
    loading: true,
    loadingMore: false,
  });
  const requestId = useRef(0);
  const pagesLoaded = useRef(1);
  const loadingMoreRef = useRef(false);
  const active = state.path === path ? state : null;
  const data = active?.data ?? null;
  const nextCursor = active?.nextCursor ?? null;
  const error = active?.error ?? null;
  const moreError = active?.moreError ?? null;
  const loading = active?.loading ?? true;
  const loadingMore = active?.loadingMore ?? false;

  useEffect(() => {
    const id = ++requestId.current;
    pagesLoaded.current = 1;
    loadingMoreRef.current = false;
    api.get<CursorPage<T>>(cursorPagePath(path, pageSize)).then(
      (page) => {
        if (id !== requestId.current) return;
        setState({ path, data: page.items, nextCursor: page.next_cursor, error: null, moreError: null, loading: false, loadingMore: false });
      },
      (e) => {
        if (id !== requestId.current) return;
        setState({ path, data: null, nextCursor: null, error: e, moreError: null, loading: false, loadingMore: false });
      },
    );
    return () => {
      if (requestId.current === id) requestId.current += 1;
    };
    // api is stable for the lifetime of the dashboard context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, pageSize]);

  function setData(updater: T[] | null | ((current: T[] | null) => T[] | null)) {
    setState((current) => {
      const base = current.path === path ? current : {
        path, data: null, nextCursor: null, error: null, moreError: null, loading: true, loadingMore: false,
      };
      const nextData = typeof updater === "function" ? updater(base.data) : updater;
      return { ...base, data: nextData };
    });
  }

  async function reload() {
    if (loadingMoreRef.current) return;
    const id = requestId.current;
    if (data === null) {
      setState((current) => current.path === path ? { ...current, loading: true } : {
        path, data: null, nextCursor: null, error: null, moreError: null, loading: true, loadingMore: false,
      });
    }
    try {
      const page = await api.get<CursorPage<T>>(cursorPagePath(path, pageSize));
      if (id !== requestId.current) return;
      setState((current) => {
        const base = current.path === path ? current : {
          path, data: null, nextCursor: null, error: null, moreError: null, loading: false, loadingMore: false,
        };
        const merged = base.data
          ? [...page.items, ...base.data.filter((item) => !page.items.some((fresh) => fresh.id === item.id))]
          : page.items;
        return {
          ...base,
          data: merged,
          nextCursor: pagesLoaded.current === 1 ? page.next_cursor : base.nextCursor,
          error: null,
          loading: false,
        };
      });
    } catch (e) {
      if (id === requestId.current) setState((current) => current.path === path ? { ...current, error: e, loading: false } : current);
    } finally {
      if (id === requestId.current) setState((current) => current.path === path ? { ...current, loading: false } : current);
    }
  }

  async function loadMore() {
    const cursor = nextCursor;
    if (!cursor || loadingMoreRef.current) return;
    const id = requestId.current;
    loadingMoreRef.current = true;
    setState((current) => current.path === path ? { ...current, loadingMore: true, moreError: null } : current);
    try {
      const page = await api.get<CursorPage<T>>(cursorPagePath(path, pageSize, cursor));
      if (id !== requestId.current) return;
      setState((current) => {
        const base = current.path === path ? current : {
          path, data: null, nextCursor: null, error: null, moreError: null, loading: false, loadingMore: false,
        };
        return { ...base, data: appendUniqueById(base.data ?? [], page.items), nextCursor: page.next_cursor, moreError: null, loadingMore: false };
      });
      pagesLoaded.current += 1;
    } catch (e) {
      if (id === requestId.current) setState((current) => current.path === path ? { ...current, moreError: e, loadingMore: false } : current);
    } finally {
      if (id === requestId.current) {
        loadingMoreRef.current = false;
        setState((current) => current.path === path ? { ...current, loadingMore: false } : current);
      }
    }
  }

  return { data, setData, error, loading, reload, nextCursor, loadingMore, moreError, loadMore };
}

/** Load data from the admin API with loading / error state. */
export function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const { api } = useDash();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  function fetchData() {
    if (!path) return Promise.resolve();
    const n = ++seq.current;
    return api.get<T>(path).then(
      (d) => {
        if (n !== seq.current) return;
        setData(d);
        setError(null);
        setLoading(false);
      },
      (e) => {
        if (n !== seq.current) return;
        setError(e);
        setLoading(false);
      },
    );
  }
  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  async function reload() {
    // Keep showing the current data while refreshing (no flicker); only show "loading" when there is nothing yet.
    if (data === null) setLoading(true);
    await fetchData();
  }
  return { data, setData, error, loading, reload };
}

export function Panel({ title, hint, children, actions }: { title: string; hint?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="card-soft p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          {hint && <p className="mt-1 max-w-3xl text-sm text-muted">{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-3 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 rounded-full transition ${checked ? "bg-brand" : "bg-slate-300"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-5" : "left-0.5"}`} />
      </button>
      {label}
    </label>
  );
}

export function SaveBar({ onSave, saving, saved, error, t }: { onSave: () => void; saving: boolean; saved: boolean; error: string | null; t: Dict }) {
  return (
    <div className="mt-4 flex items-center gap-3">
      <button type="button" className="btn-primary" onClick={onSave} disabled={saving}>
        {saving ? t.common.saving : t.common.save}
      </button>
      {saved && <span className="text-sm text-brand" role="status">✓ {t.common.saved}</span>}
      {error && <span className="text-sm text-danger" role="alert">{error}</span>}
    </div>
  );
}

/** Small save-state helper. */
export function useSaver() {
  const { t } = useDash();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await fn();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      return true;
    } catch (e) {
      setError(errorText(t, e));
      return false;
    } finally {
      setSaving(false);
    }
  }
  return { saving, saved, error, run, setError };
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="card max-h-[85vh] w-full max-w-2xl overflow-y-auto p-6 outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function CopyButton({ text, label, copied }: { text: string; label: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary btn-sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? `✓ ${copied}` : label}
    </button>
  );
}

export function fmtDate(locale: string, d: string | Date, withTime = true) {
  const tag = locale === "kk" ? "kk-KZ" : locale === "ru" ? "ru-RU" : "en-GB";
  return new Intl.DateTimeFormat(tag, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(new Date(d));
}
