"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { useId, useState } from "react";
import { f, Panel, useDash, useLoad } from "./shared";

interface Data {
  days: number;
  totals: {
    incoming: number; bot: number; followups: number; night: number; cost: number; conversations: number;
    leads: number; bookings: number; handoffs: number; medianResponseSeconds: number | null;
    botMedianResponseSeconds: number | null; botP90ResponseSeconds: number | null;
  };
  nightReplies: { conversations: number; answered: number; share: number | null };
  perDay: { day: string; incoming: number; bot: number; owner: number; night: number; cost: number }[];
}

// Palette validated (CVD, contrast) against the white card surface.
const C_IN = "#00876c";
const C_BOT = "#d97706";

function fillDays(per: Data["perDay"], days: number) {
  const map = new Map(per.map((d) => [d.day, d]));
  const out: { day: string; incoming: number; bot: number }[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
    const r = map.get(d);
    out.push({ day: d, incoming: r?.incoming ?? 0, bot: r?.bot ?? 0 });
  }
  return out;
}

function Chart({ rows, labels }: { rows: { day: string; incoming: number; bot: number }[]; labels: { incoming: string; outgoing: string } }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 220, L = 32, B = 22, T = 8;
  const max = Math.max(1, ...rows.flatMap((r) => [r.incoming, r.bot]));
  const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const band = (W - L) / rows.length;
  const bw = Math.max(2, Math.min(10, (band - 4) / 2));
  const y = (v: number) => T + (H - T - B) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const h = hover != null ? rows[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${labels.incoming} / ${labels.outgoing}`} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={L - 6} y={y(v) + 4} fontSize={10} textAnchor="end" fill="#6b7280">{v}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x0 = L + i * band + band / 2 - bw - 1;
          const bar = (v: number, x: number, c: string) => {
            if (v <= 0) return null;
            const top = y(v), base = y(0), hgt = base - top, rad = Math.min(4, bw / 2, hgt);
            return <path d={`M${x},${base} V${top + rad} Q${x},${top} ${x + rad},${top} H${x + bw - rad} Q${x + bw},${top} ${x + bw},${top + rad} V${base} Z`} fill={c} />;
          };
          return (
            <g key={r.day} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${r.day}: ${labels.incoming} ${r.incoming}, ${labels.outgoing} ${r.bot}`}>
              <rect x={L + i * band} y={T} width={band} height={H - T - B} fill={hover === i ? "#f3f4f6" : "transparent"} />
              {bar(r.incoming, x0, C_IN)}
              {bar(r.bot, x0 + bw + 2, C_BOT)}
              {(i % Math.ceil(rows.length / 6) === 0 || i === rows.length - 1) && (
                <text x={L + i * band + band / 2} y={H - 6} fontSize={10} textAnchor="middle" fill="#6b7280">{r.day.slice(5)}</text>
              )}
            </g>
          );
        })}
        <line x1={L} x2={W} y1={y(0)} y2={y(0)} stroke="#9ca3af" strokeWidth={1} />
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow" style={{ left: `${Math.min(80, ((hover + 0.5) / rows.length) * 100)}%` }}>
          <div className="font-semibold">{h.day}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: C_IN }} />{labels.incoming}: {h.incoming}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: C_BOT }} />{labels.outgoing}: {h.bot}</div>
        </div>
      )}
    </div>
  );
}

/** A figure tile whose help text is its accessible description, a hover title, and a caption shown on keyboard focus (#281). */
function Tile({ label, value, sub, help }: { label: string; value: string | number; sub?: string; help: string }) {
  const helpId = useId();
  return (
    <div className="group card p-4 focus-visible:outline focus-visible:outline-2" data-testid="analytics-tile" tabIndex={0} title={help} aria-describedby={helpId}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
      <div id={helpId} className="mt-2 hidden text-xs text-muted group-focus-visible:block">{help}</div>
    </div>
  );
}

export function AnalyticsTab() {
  const { t } = useDash();
  const [days, setDays] = useState(30);
  const [table, setTable] = useState(false);
  const d = useLoad<Data>(`analytics?days=${days}`);
  const a = t.dash.analytics;
  const tot = d.data?.totals;
  const rows = d.data ? fillDays(d.data.perDay, days) : [];
  const fmtS = (s: number | null) => (s == null ? "—" : s < 60 ? `${s} ${t.common.seconds}` : `${Math.round(s / 60)} ${t.common.minutes}`);
  const nr = d.data?.nightReplies;
  const nightSub = nr && nr.share != null ? f(a.nightAnswered, { answered: nr.answered, total: nr.conversations, share: nr.share }) : undefined;
  // The help text names the period the figures were loaded for, so it stays in step with the numbers while a new period loads.
  const n = d.data?.days ?? days;
  const h = (k: keyof typeof a.help) => f(a.help[k], { n, tab: t.dash.nav.settings });
  const tiles: { label: string; value: string | number; sub?: string; help: string }[] = tot
    ? [
        { label: a.messages, value: tot.incoming, help: h("messages") }, { label: a.botReplies, value: tot.bot, help: h("botReplies") },
        { label: a.night, value: tot.night, sub: nightSub, help: h("night") }, { label: a.leads, value: tot.leads, help: h("leads") },
        { label: a.bookings, value: tot.bookings, help: h("bookings") }, { label: a.handoffs, value: tot.handoffs, help: h("handoffs") },
        { label: a.followups, value: tot.followups, help: h("followups") }, { label: a.response, value: fmtS(tot.medianResponseSeconds), help: h("response") },
        { label: a.botMedian, value: fmtS(tot.botMedianResponseSeconds), help: h("botMedian") },
        { label: a.botP90, value: fmtS(tot.botP90ResponseSeconds), help: h("botP90") },
        { label: a.cost, value: `$${tot.cost.toFixed(2)}`, help: h("cost") },
      ]
    : [];
  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        {[7, 30, 90].map((n) => (
          <button key={n} type="button" className={n === days ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => setDays(n)}>{f(a.period, { n })}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {tiles.map((tile) => <Tile key={tile.label} {...tile} />)}
      </div>
      <Panel
        title={a.perDay}
        actions={<button type="button" className="btn-ghost btn-sm" onClick={() => setTable(!table)}>{table ? a.chartView : a.tableView}</button>}
      >
        {!d.data ? <LoadingLogo label={t.common.loading} size={40} className="py-8" /> : (
          <>
            <div className="mb-2 flex gap-4 text-xs">
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: C_IN }} />{a.incoming}</span>
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: C_BOT }} />{a.outgoing}</span>
            </div>
            {table ? (
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-muted"><th className="py-1">{t.dash.usage.day}</th><th>{a.incoming}</th><th>{a.outgoing}</th></tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.day} className="border-t border-line"><td className="py-1">{r.day}</td><td className="tabular-nums">{r.incoming}</td><td className="tabular-nums">{r.bot}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <Chart rows={rows} labels={{ incoming: a.incoming, outgoing: a.outgoing }} />}
          </>
        )}
      </Panel>
    </div>
  );
}
