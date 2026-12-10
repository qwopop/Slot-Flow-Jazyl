"use client";

import Link from "next/link";
import { useRef, useState } from "react";

interface Item {
  href: string;
  label: string;
  /** Route change (next/link) instead of an in-page anchor. */
  route?: boolean;
}

/** Menu links with one pill that glides to whichever link is hovered or focused, and a thin line under it. */
export function NavLinks({ items, label }: { items: Item[]; label: string }) {
  const box = useRef<HTMLElement>(null);
  const [pos, setPos] = useState({ x: 0, w: 0, show: false, jump: true });

  const move = (el: HTMLElement) =>
    setPos((p) => ({ x: el.offsetLeft, w: el.offsetWidth, show: true, jump: !p.show }));
  const hide = () => setPos((p) => ({ ...p, show: false }));

  const cls = "relative z-10 rounded-full px-3 py-2 transition-colors duration-200 hover:text-ink focus-visible:text-ink focus-visible:outline-2 focus-visible:outline-brand";

  return (
    <nav
      ref={box}
      aria-label={label}
      onMouseLeave={hide}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hide();
      }}
      className="relative ml-2 hidden items-center text-sm font-medium text-muted md:flex"
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute left-0 top-1/2 h-9 rounded-full bg-brand-soft ${pos.jump ? "" : "transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"}`}
        style={{ width: pos.w, transform: `translate(${pos.x}px, -50%)`, opacity: pos.show ? 1 : 0, transitionProperty: pos.jump ? "opacity" : undefined }}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute -bottom-px left-0 h-0.5 rounded-full bg-brand ${pos.jump ? "" : "transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"}`}
        style={{ width: Math.max(pos.w - 24, 0), transform: `translateX(${pos.x + 12}px)`, opacity: pos.show ? 1 : 0, transitionProperty: pos.jump ? "opacity" : undefined }}
      />
      {items.map((it) =>
        it.route ? (
          <Link key={it.href} href={it.href} className={cls} onMouseEnter={(e) => move(e.currentTarget)} onFocus={(e) => move(e.currentTarget)}>
            {it.label}
          </Link>
        ) : (
          <a key={it.href} href={it.href} className={cls} onMouseEnter={(e) => move(e.currentTarget)} onFocus={(e) => move(e.currentTarget)}>
            {it.label}
          </a>
        ),
      )}
    </nav>
  );
}
