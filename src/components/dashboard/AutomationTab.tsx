"use client";

import { useState } from "react";
import { Panel, SaveBar, Toggle, useDash, useSaver } from "./shared";

export function AutomationTab() {
  const { api, t, info, reload } = useDash();
  const [fu, setFu] = useState(info.project.followups);
  const [ho, setHo] = useState(info.project.handoff);
  const [kw, setKw] = useState(info.project.handoff.keywords.join(", "));
  const saver = useSaver();
  const units = [
    { v: 1, l: t.common.minutes },
    { v: 60, l: t.common.hours },
    { v: 1440, l: t.common.days },
  ];
  const split = (m: number) => (m % 1440 === 0 ? { n: m / 1440, u: 1440 } : m % 60 === 0 ? { n: m / 60, u: 60 } : { n: m, u: 1 });

  async function save() {
    const ok = await saver.run(() =>
      api.patch("project", {
        followups: { ...fu, delays_minutes: fu.delays_minutes.filter((d) => d >= 30) },
        handoff: { ...ho, keywords: kw.split(",").map((s) => s.trim()).filter(Boolean) },
      }),
    );
    if (ok) reload();
  }

  return (
    <div className="space-y-6">
      <Panel title={t.dash.automation.followups} hint={t.dash.automation.followupsHint}>
        <Toggle checked={fu.enabled} onChange={(v) => setFu({ ...fu, enabled: v })} label={t.dash.automation.enabled} />
        <p className="label mt-4">{t.dash.automation.delays}</p>
        <div className="space-y-2">
          {fu.delays_minutes.map((d, i) => {
            const s = split(d);
            return (
              <div key={i} className="flex items-center gap-2">
                <span className="w-6 text-sm text-muted">{i + 1}.</span>
                <input aria-label={t.dash.automation.delays} type="number" min={1} className="input w-24" value={s.n} onChange={(e) => setFu({ ...fu, delays_minutes: fu.delays_minutes.map((x, j) => (j === i ? Number(e.target.value) * s.u : x)) })} />
                <select aria-label="unit" className="input w-28" value={s.u} onChange={(e) => setFu({ ...fu, delays_minutes: fu.delays_minutes.map((x, j) => (j === i ? s.n * Number(e.target.value) : x)) })}>
                  {units.map((u) => <option key={u.v} value={u.v}>{u.l}</option>)}
                </select>
                <button type="button" className="btn-ghost btn-sm" aria-label={t.common.remove} onClick={() => setFu({ ...fu, delays_minutes: fu.delays_minutes.filter((_, j) => j !== i) })}>✕</button>
              </div>
            );
          })}
        </div>
        {fu.delays_minutes.length < 5 && (
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => setFu({ ...fu, delays_minutes: [...fu.delays_minutes, 1440] })}>+ {t.dash.automation.addDelay}</button>
        )}
        <p className="label mt-4">{t.dash.automation.quiet}</p>
        <div className="flex items-center gap-2">
          <input aria-label="quiet start" type="time" className="input w-32" value={fu.quiet_start} onChange={(e) => setFu({ ...fu, quiet_start: e.target.value })} />
          <span>—</span>
          <input aria-label="quiet end" type="time" className="input w-32" value={fu.quiet_end} onChange={(e) => setFu({ ...fu, quiet_end: e.target.value })} />
        </div>
      </Panel>
      <Panel title={t.dash.automation.handoff} hint={t.dash.automation.handoffHint}>
        <p className="mb-3 text-sm">✓ {t.dash.automation.alwaysHuman}</p>
        <div className="flex flex-col gap-3">
          <Toggle checked={ho.on_unknown} onChange={(v) => setHo({ ...ho, on_unknown: v })} label={t.dash.automation.onUnknown} />
          <Toggle checked={ho.on_complaint} onChange={(v) => setHo({ ...ho, on_complaint: v })} label={t.dash.automation.onComplaint} />
        </div>
        <label className="label mt-4" htmlFor="kw">{t.dash.automation.keywords}</label>
        <input id="kw" className="input" placeholder={t.dash.automation.keywordsPlaceholder} value={kw} onChange={(e) => setKw(e.target.value)} />
        <SaveBar t={t} onSave={save} {...saver} />
      </Panel>
    </div>
  );
}
