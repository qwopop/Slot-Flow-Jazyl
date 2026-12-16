"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * The header's outer frame. On the home page it floats over the night-sky hero as a rounded bar (#257);
 * every other page keeps the white bar across the top.
 */
export function HeaderFrame({ skipLink, children }: { skipLink: ReactNode; children: ReactNode }) {
  const home = /^\/(en|kk|ru)\/?$/.test(usePathname() || "");
  return (
    <header data-site-chrome className={home ? "sticky top-5 z-40 h-0 px-4 sm:top-6 sm:px-6" : "sticky top-0 z-40 border-b border-line bg-page"}>
      {skipLink}
      <div
        className={
          home
            ? "mx-auto flex h-[60px] max-w-[1120px] items-center gap-2 rounded-full bg-white/88 pl-4 pr-2 shadow-[0_8px_30px_rgba(6,20,26,0.14)] ring-1 ring-inset ring-white/70 backdrop-blur-[6px] backdrop-saturate-[1.8] sm:gap-4 sm:pl-[18px]"
            : "container-x flex h-16 items-center gap-2 sm:gap-4"
        }
      >
        {children}
      </div>
    </header>
  );
}
