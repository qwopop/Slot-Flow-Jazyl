"use client";

import { useEffect, useState } from "react";
import { useBrowserValue } from "@/lib/browser-hooks";

interface Step { title: string; text: string }
interface Msg { time: string; who: string; text: string }
interface Labels { phoneName: string; typing: string; pause: string; resume: string; panelTitle: string }

const STEP_MS = 9000;
/** Messages of the story that are on screen once each step has finished. */
const MESSAGES_AT = [2, 3, 5];
/** Owner-panel entries in order of appearance (indices into ownerItems) and how many are shown after each step. */
const PANEL_ORDER = [1, 0, 2, 3];
const PANEL_AT = [0, 1, 4];

function Dots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="sf-bounce h-1.5 w-1.5 rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.16}s` }} />
      ))}
    </span>
  );
}

/**
 * "Works for three": a phone plays one customer story (bot shows typing dots, the customer's text appears in the input
 * before it is sent) while the owner's panel fills in. Autoplays; click the screen to pause and resume.
 */
export function ThreeSteps({ steps, messages, items, labels }: { steps: Step[]; messages: Msg[]; items: string[]; labels: Labels }) {
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [shown, setShown] = useState(0);
  const [panel, setPanel] = useState(0);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState(0);
  const reduced = useBrowserValue(() => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "1" : ""), "") === "1";

  const target = MESSAGES_AT[step] ?? messages.length;
  const panelTarget = PANEL_AT[step] ?? PANEL_ORDER.length;

  function goTo(i: number, manual = false) {
    setStep(i);
    setRun((r) => r + 1);
    setShown(MESSAGES_AT[i - 1] ?? 0);
    setPanel(PANEL_AT[i - 1] ?? 0);
    setTyping(false);
    setDraft(0);
    if (manual) setPaused(false);
  }

  // The sequencer: one timer at a time, so pausing simply stops scheduling and resuming carries on from the same state.
  useEffect(() => {
    if (reduced || paused) return;
    const m = messages[shown];
    let delay: number;
    let fn: () => void;
    if (shown < target && m) {
      if (m.who === "customer") {
        const chunk = Math.max(1, Math.ceil(m.text.length / 36));
        if (draft < m.text.length) {
          delay = draft === 0 ? 550 : 32;
          fn = () => setDraft((d) => Math.min(m.text.length, d + chunk));
        } else {
          delay = 320;
          fn = () => {
            setShown((s) => s + 1);
            setDraft(0);
          };
        }
      } else if (!typing) {
        delay = 450;
        fn = () => setTyping(true);
      } else {
        delay = Math.min(1700, 650 + m.text.length * 16);
        fn = () => {
          setTyping(false);
          setShown((s) => s + 1);
        };
      }
    } else if (panel < panelTarget) {
      delay = 450;
      fn = () => setPanel((p) => p + 1);
    } else {
      return;
    }
    const id = setTimeout(fn, delay);
    return () => clearTimeout(id);
  }, [reduced, paused, messages, shown, target, typing, draft, panel, panelTarget]);

  const visible = messages.slice(0, reduced ? target : shown);
  const panelCount = reduced ? panelTarget : panel;
  const composing = !reduced && shown < target && messages[shown]?.who === "customer" ? messages[shown].text.slice(0, draft) : "";
  const botTyping = !reduced && typing;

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
              onClick={() => goTo(i, true)}
              className="block w-full rounded-xl px-1 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <span className={`text-xs font-semibold tabular-nums ${active ? "text-brand" : "text-slate-300"}`}>0{i + 1}</span>
              <span className={`block text-xl font-bold transition-colors ${active ? "text-ink" : "text-slate-300"}`}>{s.title}</span>
              <span className={`mt-1 block text-sm leading-relaxed transition-colors ${active ? "text-muted" : "text-slate-300"}`}>{s.text}</span>
              <span className="mt-3 block h-0.5 w-full overflow-hidden rounded-full bg-line">
                {active && (
                  <span
                    key={`${step}-${run}`}
                    className={`block h-full bg-brand ${reduced ? "w-full" : "sf-progress"}`}
                    style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
                    onAnimationEnd={() => goTo((step + 1) % steps.length)}
                  />
                )}
                {!active && i < step && <span className="block h-full w-full bg-brand/40" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Phone */}
      <div className="mx-auto [perspective:1400px]">
        <div className="group relative w-[18rem] transition-transform duration-700 ease-out lg:[transform:rotateY(-11deg)_rotateX(3deg)] lg:hover:[transform:rotateY(-3deg)_rotateX(1deg)]" style={{ transformStyle: "preserve-3d" }}>
          {/* side buttons */}
          <span aria-hidden className="absolute -left-[3px] top-[5.5rem] h-7 w-[4px] rounded-l bg-gradient-to-b from-slate-500 to-slate-700" />
          <span aria-hidden className="absolute -left-[3px] top-[8.5rem] h-12 w-[4px] rounded-l bg-gradient-to-b from-slate-500 to-slate-700" />
          <span aria-hidden className="absolute -left-[3px] top-[11.5rem] h-12 w-[4px] rounded-l bg-gradient-to-b from-slate-500 to-slate-700" />
          <span aria-hidden className="absolute -right-[3px] top-[9rem] h-20 w-[4px] rounded-r bg-gradient-to-b from-slate-500 to-slate-700" />

          {/* titanium frame */}
          <div className="rounded-[3.1rem] bg-gradient-to-br from-slate-400 via-slate-800 to-slate-500 p-[3px] shadow-[0_40px_60px_-20px_rgba(15,23,42,0.55),0_18px_30px_-12px_rgba(15,23,42,0.4),inset_0_0_0_1px_rgba(255,255,255,0.25)]">
            <div className="rounded-[2.95rem] bg-slate-950 p-[9px] shadow-[inset_0_0_8px_rgba(0,0,0,0.9)]">
              <div className="relative overflow-hidden rounded-[2.3rem] bg-[#e8eee9]">
                {/* status bar + island */}
                <div className="relative bg-brand px-5 pb-1 pt-2.5 text-[10.5px] font-semibold text-white" aria-hidden>
                  <span className="absolute left-1/2 top-2 h-[1.15rem] w-[5.2rem] -translate-x-1/2 rounded-full bg-black">
                    <span className="absolute right-2.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-slate-700 ring-1 ring-slate-600" />
                  </span>
                  <div className="flex items-center justify-between">
                    <span>23:10</span>
                    <span className="flex items-center gap-1">
                      <span className="flex items-end gap-[1.5px]">
                        {[4, 6, 8, 10].map((h) => (
                          <span key={h} className="w-[2.5px] rounded-sm bg-white" style={{ height: h }} />
                        ))}
                      </span>
                      <span className="relative ml-1 h-2.5 w-5 rounded-[3px] border border-white/80">
                        <span className="absolute inset-[1.5px] right-[3px] rounded-[1px] bg-white" />
                      </span>
                    </span>
                  </div>
                </div>
                {/* chat header */}
                <div className="flex items-center gap-2 bg-brand px-4 pb-3 pt-4 text-white">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-white/25 text-sm font-bold">{labels.phoneName.charAt(0)}</span>
                  <div className="leading-tight">
                    <p className="text-[13.5px] font-semibold">{labels.phoneName}</p>
                    <p className="text-[10.5px] text-white/80">{botTyping ? labels.typing : "online"}</p>
                  </div>
                </div>
                {/* messages */}
                <div className="flex h-[24.5rem] flex-col justify-end gap-2 overflow-hidden px-2.5 py-3" aria-hidden>
                  {visible.map((m, i) => (
                    <div key={i} className={`flex animate-fade-up ${m.who === "customer" ? "justify-end" : "justify-start"}`}>
                      <p className={`max-w-[88%] rounded-2xl px-3 py-2 text-[12.5px] leading-snug shadow-[0_1px_1px_rgba(15,23,42,0.12)] ${m.who === "customer" ? "rounded-br-md bg-[#d4f1de]" : "rounded-bl-md bg-white"}`}>
                        {m.text}
                        <span className="mt-0.5 block text-right text-[9.5px] text-slate-400">{m.time}</span>
                      </p>
                    </div>
                  ))}
                  {botTyping && (
                    <div className="flex animate-fade-up justify-start">
                      <p className="rounded-2xl rounded-bl-md bg-white px-3.5 py-2 shadow-[0_1px_1px_rgba(15,23,42,0.12)]"><Dots /></p>
                    </div>
                  )}
                </div>
                {/* input */}
                <div className="flex items-center gap-2 bg-white/75 px-3 pb-5 pt-2.5" aria-hidden>
                  <span className="flex min-h-8 flex-1 items-center overflow-hidden rounded-full bg-white px-3 text-[12px] leading-tight shadow-inner">
                    {composing ? (
                      <span className="line-clamp-2">
                        {composing}
                        <span className="sf-caret ml-px inline-block h-3 w-px translate-y-0.5 bg-slate-500" />
                      </span>
                    ) : (
                      <span className="text-slate-300">…</span>
                    )}
                  </span>
                  <span className={`grid h-8 w-8 place-items-center rounded-full bg-brand text-white transition-transform ${composing ? "scale-100" : "scale-90 opacity-80"}`}>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M3 20.5 21 12 3 3.5v6.6l11 1.9-11 1.9z" /></svg>
                  </span>
                </div>
                <span aria-hidden className="absolute bottom-1.5 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-slate-900/80" />

                {/* glass reflection */}
                <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.28)_0%,rgba(255,255,255,0.06)_28%,transparent_42%)]" />

                {/* click the screen to pause / resume */}
                {!reduced && (
                  <button
                    type="button"
                    aria-pressed={paused}
                    aria-label={paused ? labels.resume : labels.pause}
                    onClick={() => setPaused((p) => !p)}
                    className="absolute inset-0 z-10 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                  >
                    <span className={`absolute bottom-9 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur transition-opacity ${paused ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>
                      {paused ? (
                        <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>
                      ) : (
                        <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                      )}
                      {paused ? labels.resume : labels.pause}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
          {/* ground shadow */}
          <span aria-hidden className="absolute -bottom-7 left-1/2 h-6 w-[78%] -translate-x-1/2 rounded-[50%] bg-slate-900/25 blur-xl" />
        </div>
      </div>

      {/* Owner panel */}
      <div className="card mx-auto w-full max-w-sm p-4 shadow-xl shadow-slate-200/60 lg:mx-0" aria-live="off">
        <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          {labels.panelTitle}
        </p>
        <ul className="space-y-2">
          {PANEL_ORDER.map((idx, k) =>
            k < panelCount && items[idx] ? (
              <li key={`on-${k}`} className="animate-fade-up rounded-xl bg-brand-soft px-3.5 py-3 text-sm font-medium">
                {items[idx]}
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
