import Link from "next/link";
import type { CSSProperties } from "react";
import type { Dict } from "@/i18n";
import { HeroClock } from "./HeroClock";
import { PHONE_WINDOWS, WINDOWS_OFF } from "./night-sky";

// The artwork in public/hero/ is 768×512 units; everything on it is placed in those units.
const W = 768;
const H = 512;
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

/** When each conversation's question appears (s); its phone lights up 0.4 s before and the answer follows 1.2 s after. */
const CHAT_AT = [5.2, 7.8, 10.4];
// The mountains and the TV tower in front of the setting sun, cut from the sunset picture (pixels of the 2304×1536 original).
const RIDGE = { left: 1560 / 3, top: 560 / 3, width: 600 / 3, height: 340 / 3 };

const bubble = "sf-pop whitespace-nowrap px-3.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.28)]";

/** The skyline: sunset over the mountains turns to night, windows switch off, three conversations appear. Decorative. */
function Skyline({ chats }: { chats: Dict["hero"]["chats"] }) {
  return (
    <div className="sf-stage" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hero/night.webp" alt="" width={2304} height={1536} fetchPriority="high" className="absolute inset-0 h-full w-full" />
      <div className="sf-dusk absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/hero/sunset.webp" alt="" width={2304} height={1536} fetchPriority="high" className="absolute inset-0 h-full w-full" />
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <defs>
            <radialGradient id="sf-sun-glow">
              <stop offset="0" stopColor="#FFC56E" stopOpacity=".85" />
              <stop offset=".4" stopColor="#FF9F5A" stopOpacity=".32" />
              <stop offset="1" stopColor="#FF8A50" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="sf-sun-disk">
              <stop offset="0" stopColor="#FFF6D8" />
              <stop offset=".7" stopColor="#FFD98C" />
              <stop offset="1" stopColor="#FFB861" />
            </radialGradient>
          </defs>
          <g className="sf-sun">
            <circle cx="640" cy="216" r="70" fill="url(#sf-sun-glow)" />
            <circle cx="640" cy="216" r="17" fill="url(#sf-sun-disk)" />
          </g>
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/hero/ridge.webp"
          alt=""
          width={600}
          height={340}
          className="absolute"
          style={{ left: pct(RIDGE.left, W), top: pct(RIDGE.top, H), width: pct(RIDGE.width, W), height: pct(RIDGE.height, H) }}
        />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="sf-phone-glow">
            <stop offset="0" stopColor="#BFEBFF" stopOpacity=".6" />
            <stop offset="1" stopColor="#BFEBFF" stopOpacity="0" />
          </radialGradient>
        </defs>
        {WINDOWS_OFF.map(([x, y, w, h, d]) => (
          <rect key={`${x}-${y}`} className="sf-shade" style={delay(d)} x={x - 1.3} y={y - 1.3} width={w + 2.6} height={h + 2.6} rx="0.8" fill="#131B35" />
        ))}
        {PHONE_WINDOWS.map(([x, y, w, h], i) => (
          <g key={`${x}-${y}`} className="sf-light" style={delay(CHAT_AT[i] - 0.4)}>
            <circle cx={x + w / 2} cy={y + h / 2} r="13" fill="url(#sf-phone-glow)" />
            <rect x={x - 0.5} y={y - 0.5} width={w + 1} height={h + 1} fill="#D6F3FF" />
          </g>
        ))}
      </svg>
      {chats.map((c, i) => {
        const [x, y] = PHONE_WINDOWS[i];
        return (
          <div
            key={c.q}
            lang={c.lang}
            // Phones show only the middle conversation: the others fall outside the narrow view of the picture.
            className={`absolute flex-col items-start gap-1.5 text-[15px] font-medium leading-[1.3] tracking-[-0.01em] ${i === 1 ? "flex" : "hidden min-[861px]:flex"}`}
            style={{ left: `calc(${pct(x, W)} - 86px)`, bottom: `calc(${pct(H - y, H)} + 30px)` }}
          >
            <p className={`${bubble} rounded-[19px] rounded-bl-md bg-white text-ink`} style={delay(CHAT_AT[i])}>{c.q}</p>
            <p className={`${bubble} ml-[26px] rounded-[19px] rounded-br-md bg-[#0F7B63] text-white`} style={delay(CHAT_AT[i] + 1.2)}>{c.a}</p>
          </div>
        );
      })}
    </div>
  );
}

/** First screen of the landing page (#257): one screen tall, the text over the sky and mountains, the city below. */
export function NightHero({ t, createHref }: { t: Dict; createHref: string }) {
  return (
    <section className="sf-hero relative overflow-hidden bg-[#0E1440] text-white" aria-labelledby="hero-title">
      <Skyline chats={t.hero.chats} />
      {/* Darkens the top of the sky so the white text reads even at sunset. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(8,12,36,0.62)_0%,rgba(8,12,36,0.38)_38%,rgba(8,12,36,0)_62%)]" />
      <div className="sf-hero-text relative mx-auto flex max-w-[1120px] flex-col items-center px-6 text-center">
        <h1 id="hero-title" className="sf-hero-title text-balance font-bold leading-[1.02] tracking-[-0.04em]">
          <span className="block">{t.hero.title}</span>
          <span className="block">{t.hero.titleAccent}</span>
        </h1>
        <p className="sf-hero-sub max-w-[780px] text-balance leading-[1.42]">{t.hero.subtitle}</p>
        <div className="sf-hero-cta flex flex-wrap justify-center gap-3 font-semibold [text-shadow:none]">
          <Link href={createHref} className="flex h-[52px] items-center rounded-full bg-white px-7 text-[#0A4A3C] transition hover:bg-[#E6F2EE] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#2E9BFF]">
            {t.hero.ctaCreate}
          </Link>
          <a href="#demo" className="flex h-[52px] items-center rounded-full bg-white/16 px-7 text-white ring-1 ring-inset ring-white/32 transition hover:bg-white/26 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#2E9BFF]">
            {t.hero.ctaDemo}
          </a>
        </div>
        <HeroClock />
      </div>
    </section>
  );
}
