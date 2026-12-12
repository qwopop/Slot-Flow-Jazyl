"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { Modal, useDash, useLoad } from "./shared";

interface TraceData {
  content: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: string;
  trace: {
    language: string;
    model: string;
    night: boolean;
    promptParts: { name: string; chars: number }[];
    retrieved: { title: string; score: number; snippet: string }[];
    toolCalls: { name: string; arguments: unknown; result: unknown }[];
  } | null;
}

export function TraceView({ trace, tokens, cost }: { trace: TraceData["trace"]; tokens?: [number, number]; cost?: number }) {
  const { t } = useDash();
  if (!trace) return null;
  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div><dt className="label">{t.dash.trace.language}</dt><dd>{trace.language}</dd></div>
        <div><dt className="label">{t.dash.trace.model}</dt><dd>{trace.model}</dd></div>
        <div><dt className="label">{t.dash.trace.night}</dt><dd>{trace.night ? t.common.yes : t.common.no}</dd></div>
        {tokens && <div><dt className="label">{t.dash.trace.tokens}</dt><dd>{tokens[0]} / {tokens[1]}</dd></div>}
        {cost !== undefined && <div className="col-span-2"><dt className="label">{t.dash.trace.cost}</dt><dd>${cost.toFixed(5)}</dd></div>}
      </dl>
      <div>
        <h3 className="label">{t.dash.trace.parts}</h3>
        <ul className="flex flex-wrap gap-2">
          {trace.promptParts.map((p) => (
            <li key={p.name} className="chip">{p.name} · {p.chars} {t.dash.trace.chars}</li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="label">{t.dash.trace.retrieved}</h3>
        {trace.retrieved.length ? (
          <ul className="space-y-2">
            {trace.retrieved.map((r, i) => (
              <li key={i} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-semibold">{r.title} · {r.score}</p>
                <p className="mt-1 text-xs text-muted">{r.snippet}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t.dash.trace.noRetrieved}</p>
        )}
      </div>
      <div>
        <h3 className="label">{t.dash.trace.tools}</h3>
        {trace.toolCalls.length ? (
          <ul className="space-y-2">
            {trace.toolCalls.map((c, i) => (
              <li key={i} className="rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                <p className="text-emerald-300">{c.name}({JSON.stringify(c.arguments)})</p>
                <p className="mt-1 text-slate-400">→ {JSON.stringify(c.result)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t.dash.trace.noTools}</p>
        )}
      </div>
    </div>
  );
}

export function TraceModal({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const { t } = useDash();
  const { data } = useLoad<TraceData>(`messages/${messageId}/trace`);
  return (
    <Modal title={t.dash.trace.title} onClose={onClose}>
      {!data ? <LoadingLogo label={t.common.loading} size={40} className="py-6" /> : (
        <>
          <p className="mb-4 rounded-xl border border-line bg-slate-50 p-3 text-sm">{data.content}</p>
          <TraceView trace={data.trace} tokens={[data.tokens_in, data.tokens_out]} cost={Number(data.cost_usd)} />
        </>
      )}
    </Modal>
  );
}
