"use client";

import { useEffect, useState } from "react";
import { useBrowserValue } from "@/lib/browser-hooks";

interface Step { title: string; text: string }
interface Msg { time: string; who: string; text: string }

const STEP_MS = 7000;
/** How many chat messages of the story are visible at each step. */
const MESSAGES_AT = [2, 3, 5];
/** Owner-panel entries in order of appearance (indices into ownerItems) and how many are visible at each step. */
const PANEL_ORDER = [1, 0, 2, 3];
const PANEL_AT = [0, 1, 4];

/** "Works for three": a phone chat that plays one customer story while the owner's panel fills in. Autoplays until the visitor picks a step. */
export function ThreeSteps({ steps, messages, phoneName, panelTitle, panelItems }: { steps: Step[]; messages: Msg[]; phoneName: string; panelTitle: string; panelItems: string[] }) {
  const [step, setStep] = useState(0);
  const [manual, setManual] = useState(false);
  const reduced = useBrowserValue(() => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "1" : ""), "") === "1";
  const auto = !manual && !reduced;

  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % steps.length), STEP_MS);
    return () => clearTimeout(id);
  }, [auto, step, steps.length]);

  const shown = messages.slice(0, MESSAGES_AT[step] ?? messages.length);
  const visiblePanel = PANEL_AT[step] ?? PANEL_ORDER.length;

  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1fr_auto_1fr]">
      {/* Steps */}
      <div role="tablist" aria-orientation="vertical" className="space-y-1">
        {steps.map((s, i) => {
          const active = i === step;
          return (
            <button
              key={s.title}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setManual(true);
                setStep(i);
              }}
              className="block w-full rounded-xl px-1 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <span className={`text-xs font-semibold tabular-nums ${active ? "text-brand" : "text-slate-300"}`}>0{i + 1}</span>
              <span className={`block text-xl font-bold transition-colors ${active ? "text-ink" : "text-slate-300"}`}>{s.title}</span>
              <span className={`mt-1 block text-sm leading-relaxed transition-colors ${active ? "text-muted" : "text-slate-300"}`}>{s.text}</span>
              <span className="mt-3 block h-0.5 w-full overflow-hidden rounded-full bg-line">
                {active && <span key={`${step}-${auto}`} className={`block h-full bg-brand ${auto ? "sf-progress" : "w-full"}`} style={{ animationDuration: `${STEP_MS}ms` }} />}
                {!active && i < step && <span className="block h-full w-full bg-brand/40" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Phone */}
      <div className="mx-auto w-[17rem] rounded-[2.6rem] border-[9px] border-slate-900 bg-slate-900 shadow-2xl shadow-slate-400/40" aria-hidden>
        <div className="overflow-hidden rounded-[1.9rem] bg-[#e8eee9]">
          <div className="flex items-center gap-2 bg-brand px-4 pb-2.5 pt-5 text-white">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-white/25 text-xs font-bold">{phoneName.charAt(0)}</span>
            <div className="leading-tight">
              <p className="text-[13px] font-semibold">{phoneName}</p>
              <p className="text-[10px] text-white/75">online</p>
            </div>
          </div>
          <div className="flex h-[25rem] flex-col justify-end gap-2 overflow-hidden px-2.5 py-3">
            {shown.map((m, i) => (
              <div key={i} className={`flex animate-fade-up ${m.who === "customer" ? "justify-end" : "justify-start"}`}>
                <p className={`max-w-[88%] rounded-2xl px-3 py-2 text-[12.5px] leading-snug shadow-sm ${m.who === "customer" ? "rounded-br-md bg-[#d4f1de]" : "rounded-bl-md bg-white"}`}>
                  {m.text}
                  <span className="mt-0.5 block text-right text-[9.5px] text-slate-400">{m.time}</span>
                </p>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 bg-white/70 px-3 py-2.5">
            <span className="h-7 flex-1 rounded-full bg-white" />
            <span className="h-7 w-7 rounded-full bg-brand" />
          </div>
        </div>
      </div>

      {/* Owner panel */}
      <div className="card mx-auto w-full max-w-sm p-4 shadow-xl shadow-slate-200/60 lg:mx-0" aria-live="off">
        <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          {panelTitle}
        </p>
        <ul className="space-y-2">
          {PANEL_ORDER.map((idx, k) =>
            k < visiblePanel && panelItems[idx] ? (
              <li key={`on-${step}-${k}`} className="animate-fade-up rounded-xl bg-brand-soft px-3.5 py-3 text-sm font-medium" style={{ animationDelay: `${(k % 3) * 0.35}s` }}>
                {panelItems[idx]}
              </li>
            ) : (
              <li key={`off-${k}`} className="flex h-12 items-center gap-3 rounded-xl border border-line/70 px-3.5" aria-hidden>
                <span className="h-5 w-5 rounded-md bg-slate-100" />
                <span className="h-2.5 flex-1 rounded-full bg-slate-100" />
              </li>
            ),
          )}
        </ul>
      </div>
    </div>
  );
}
