"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { errorText, f, fmtDate, Panel, useDash, useLoad } from "./shared";

interface Doc {
  id: string;
  kind: string;
  title: string;
  source: string | null;
  status: "pending" | "indexing" | "ready" | "error";
  error: string | null;
  chunk_count: number;
  created_at: string;
}

export function KnowledgeTab() {
  const { api, t, locale } = useDash();
  const docs = useLoad<Doc[]>("knowledge");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  // Refresh while something is indexing.
  useEffect(() => {
    if (!docs.data?.some((d) => d.status === "pending" || d.status === "indexing")) return;
    const id = setTimeout(docs.reload, 2000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs.data]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      await docs.reload();
      return true;
    } catch (e) {
      setErr(errorText(t, e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Upload one or several files (picked or dropped), one after another. */
  async function uploadFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    await run(async () => {
      for (const fl of files) {
        const fd = new FormData();
        fd.append("file", fl);
        await api.post("knowledge", fd);
      }
    });
  }

  return (
    <div className="space-y-6">
      <Panel title={t.dash.knowledge.title} hint={t.dash.knowledge.hint}>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="label">{t.dash.knowledge.upload}</p>
            <input
              ref={file}
              type="file"
              multiple
              aria-label={t.dash.knowledge.upload}
              accept=".pdf,.docx,.txt,.md,.csv,.html"
              className="sr-only"
              onChange={(e) => {
                uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => file.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); uploadFiles(e.dataTransfer.files); }}
              className={`flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors disabled:cursor-wait ${dragging ? "border-brand bg-brand-soft" : "border-line bg-white hover:border-brand hover:bg-brand-soft/40"}`}
            >
              <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand"><Icon name="upload" className="h-5 w-5" /></span>
              <span className="text-sm font-semibold">{busy ? t.dash.knowledge.uploading : dragging ? t.dash.knowledge.dropNow : t.dash.knowledge.chooseFile}</span>
              {!busy && !dragging && <span className="text-xs text-muted">{t.dash.knowledge.dragHere}</span>}
              <span className="text-xs text-muted">PDF, DOCX, TXT · ≤ 15 MB</span>
            </button>
          </div>
          <form className="rounded-xl bg-slate-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post("knowledge", { url }))) setUrl(""); }}>
            <label className="label" htmlFor="kb-url">{t.dash.knowledge.addUrl}</label>
            <input id="kb-url" className="input" type="url" required placeholder={t.dash.knowledge.urlPlaceholder} value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="btn-secondary btn-sm mt-2" disabled={busy}>{t.common.add}</button>
          </form>
          <form className="rounded-xl bg-slate-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post("knowledge", { title, text }))) { setTitle(""); setText(""); } }}>
            <p className="label">{t.dash.knowledge.addText}</p>
            <input aria-label={t.dash.knowledge.textTitle} className="input mb-2" required placeholder={t.dash.knowledge.textTitle} value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea aria-label={t.dash.knowledge.textBody} className="input min-h-20" required placeholder={t.dash.knowledge.textBody} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn-secondary btn-sm mt-2" disabled={busy}>{t.common.add}</button>
          </form>
        </div>
        {err && <p className="mt-3 text-sm text-danger" role="alert">{err}</p>}
      </Panel>
      <section className="card divide-y divide-line">
        {docs.data?.length === 0 && <p className="p-6 text-sm text-muted">{t.dash.knowledge.empty}</p>}
        {docs.data?.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <span className="chip">{d.kind}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{d.title}</p>
              <p className="text-xs text-muted">{fmtDate(locale, d.created_at)} · {f(t.dash.knowledge.chunks, { n: d.chunk_count })}{d.error ? ` · ${d.error}` : ""}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${d.status === "ready" ? "bg-brand-soft text-brand" : d.status === "error" ? "bg-red-50 text-danger" : "bg-amber-50 text-amber-700"}`}>
              {t.dash.knowledge.status[d.status]}
            </span>
            <button type="button" className="btn-ghost btn-sm" onClick={() => run(() => api.post(`knowledge/${d.id}/reindex`))}>{t.dash.knowledge.reindex}</button>
            <button type="button" className="btn-danger btn-sm" onClick={() => run(() => api.del(`knowledge/${d.id}`))}>{t.common.delete}</button>
          </div>
        ))}
      </section>
    </div>
  );
}
