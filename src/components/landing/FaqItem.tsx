"use client";

import { useRef, useState } from "react";
import { FaqIcon } from "./FaqIcon";

const EASE = "cubic-bezier(0.37, 0, 0.63, 1)"; // a sine-like ease: starts and ends gently and never moves fast, so no frame jumps
const OPEN_MS = 400;
const CLOSE_MS = 360;

/**
 * One FAQ question. A native <details>, so it works without JavaScript and by keyboard; with JavaScript the
 * answer slides open and shut (Web Animations API) instead of jumping, unless the visitor prefers reduced motion.
 */
export function FaqItem({ icon, question, answer }: { icon: string; question: string; answer: string }) {
  const details = useRef<HTMLDetailsElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const running = useRef<Animation | null>(null);
  const target = useRef<boolean | null>(null); // the state the visitor asked for; null until the first click
  const [shown, setShown] = useState(false); // drives the plus, which turns at once

  function toggle(e: React.MouseEvent) {
    const d = details.current;
    const b = body.current;
    if (!d || !b || typeof b.animate !== "function") return; // no animation support: keep the native behaviour
    e.preventDefault();
    const opening = !(target.current ?? d.open); // the real attribute, so a click before hydration cannot get out of step
    target.current = opening;
    setShown(opening);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = d.open ? b.getBoundingClientRect().height : 0; // where a half-finished animation currently is
    running.current?.cancel();
    running.current = null;
    if (opening) d.open = true;
    if (reduced) {
      d.open = opening;
      return;
    }
    const to = opening ? b.scrollHeight : 0;
    // the height moves the whole time; the fade is held back at the start (opening) or ends early (closing), so text is revealed and hidden cleanly
    const keyframes: Keyframe[] = opening
      ? [{ height: `${from}px`, opacity: Math.min(1, from / to), offset: 0 }, { opacity: Math.min(1, from / to), offset: 0.2 }, { height: `${to}px`, opacity: 1, offset: 1 }]
      : [{ height: `${from}px`, opacity: 1, offset: 0 }, { opacity: 0, offset: 0.7 }, { height: "0px", opacity: 0, offset: 1 }];
    const a = b.animate(keyframes, { duration: opening ? OPEN_MS : CLOSE_MS, easing: EASE });
    running.current = a;
    a.onfinish = () => {
      if (running.current !== a) return;
      running.current = null;
      if (!opening) d.open = false;
    };
  }

  return (
    <details ref={details} className="px-6 py-4">
      <summary onClick={toggle} className="flex cursor-pointer list-none items-center gap-4 font-medium focus-visible:outline-2 focus-visible:outline-brand">
        <FaqIcon name={icon} />
        <span className="flex-1">{question}</span>
        <span className={`text-xl text-brand transition-transform duration-[400ms] ease-[cubic-bezier(0.37,0,0.63,1)] ${shown ? "rotate-45" : ""}`} aria-hidden>+</span>
      </summary>
      <div ref={body} data-faq-body className="overflow-hidden">
        <p className="pt-3 text-sm leading-relaxed text-muted">{answer}</p>
      </div>
    </details>
  );
}
