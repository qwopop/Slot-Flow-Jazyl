import type { ReactNode } from "react";

const P = {
  dialogs: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  leads: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  bookings: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4" /></>,
  settings: <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />,
  knowledge: <><path d="M21 8l-9-5-9 5v8l9 5 9-5z" /><path d="M3.3 7.5L12 12l8.7-4.5M12 22V12" /></>,
  channels: <path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" />,
  automation: <path d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" />,
  schedule: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  integrations: <path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z" />,
  test: <path d="M5 3l14 9-14 9V3z" />,
  analytics: <path d="M18 20V10M12 20V4M6 20v-6" />,
  usage: <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />,
  missing: <><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></>,
  notifications: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />,
  link: <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />,
  search: <path d="M21 21l-4.3-4.3M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16z" />,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5M12 3v12" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof P;

/** Simple outline icons (stroke follows the text colour). */
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {P[name]}
    </svg>
  );
}

/** Empty-state picture: two chat bubbles and a sparkle. */
export function ChatIllustration() {
  return (
    <svg viewBox="0 0 220 150" className="h-36 w-auto" aria-hidden="true">
      <rect x="14" y="26" width="104" height="68" rx="28" fill="#eef1f5" />
      <path d="M44 90l-14 22 34-14z" fill="#eef1f5" />
      <circle cx="46" cy="60" r="6" fill="#cfd6e0" />
      <circle cx="68" cy="60" r="6" fill="#cfd6e0" />
      <circle cx="90" cy="60" r="6" fill="#cfd6e0" />
      <rect x="92" y="48" width="112" height="76" rx="30" fill="#3aa585" />
      <path d="M180 118l14 22-36-16z" fill="#3aa585" />
      <path d="M148 68c1.6 9 4.4 12.2 14 14-9.6 1.8-12.4 5-14 14-1.6-9-4.4-12.2-14-14 9.6-1.8 12.4-5 14-14z" fill="#fff" />
      <path d="M176 22l-6 12M192 34l-12 6M164 14l-1 8" stroke="#3aa585" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
