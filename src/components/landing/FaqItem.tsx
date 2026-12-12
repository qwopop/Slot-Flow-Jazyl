"use client";

import { useRef, useState } from "react";
import { FaqIcon } from "./FaqIcon";

/**
 * One FAQ question. A native <details>, so it works without JavaScript and by keyboard; with JavaScript the
 * answer slides open and shut (Web Animations API) instead of jumping, unless the visitor prefers reduced motion.
 */
export function FaqItem({ icon, question, answer }: { icon: string; question: string; answer: string }) {
  const details = useRef<HTMLDetailsElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const running = useRef<Animation | null>(null);
  const [shown, setShown] = useState(false); // the state the visitor asked for; the plus follows it at once

  function toggle(e: React.MouseEvent) {
    const d = details.current;
    const b = body.current;
    if (!d || !b || typeof b.animate !== "function") return; // no animation support: keep the native behaviour
    e.preventDefault();
    const opening = !shown;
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
    const a = b.animate(
      { height: [`${from}px`, `${to}px`], opacity: opening ? [Math.min(1, from / to), 1] : [1, 0] },
      { duration: opening ? 280 : 220, easing: opening ? "cubic-bezier(0.22, 1, 0.36, 1)" : "ease-in" },
    );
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
        <span className={`text-xl text-brand transition-transform duration-300 ${shown ? "rotate-45" : ""}`} aria-hidden>+</span>
      </summary>
      <div ref={body} data-faq-body className="overflow-hidden">
        <p className="pt-3 text-sm leading-relaxed text-muted">{answer}</p>
      </div>
    </details>
  );
}
