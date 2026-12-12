/** Browser-side attribution (#38, #39): a random visitor id and the UTM parameters of the last visit that had any. No cookies, nothing personal. */
import type { Attribution } from "@/server/engine/funnel";

const KEY = "sf_attr";
type Stored = { visitorId: string; utm?: { source?: string; medium?: string; campaign?: string } };

function randomId() {
  return crypto.randomUUID().replace(/-/g, "");
}

function read(): Stored {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as Stored | null;
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved.visitorId)) return saved;
  } catch {
    /* storage blocked or corrupt */
  }
  return { visitorId: randomId() };
}

/** Reads utm_source / utm_medium / utm_campaign from the page URL and remembers them. Call once on landing. */
export function captureAttribution(search = window.location.search): Attribution {
  const stored = read();
  const q = new URLSearchParams(search);
  const utm = { source: q.get("utm_source") ?? undefined, medium: q.get("utm_medium") ?? undefined, campaign: q.get("utm_campaign") ?? undefined };
  if (utm.source || utm.medium || utm.campaign) stored.utm = Object.fromEntries(Object.entries(utm).filter(([, v]) => v)) as Stored["utm"];
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    /* ignore */
  }
  return stored;
}

export function getAttribution(): Attribution {
  return read();
}

/** Fire-and-forget beacon; a failure must never disturb the page. */
export function trackEvent(event: "landing_view" | "pricing_click", plan?: string) {
  const body = JSON.stringify({ event, plan, ...getAttribution() });
  fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}
