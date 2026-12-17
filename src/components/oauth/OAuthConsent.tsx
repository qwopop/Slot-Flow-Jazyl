"use client";

import { useEffect, useState } from "react";
import { f } from "@/components/dashboard/shared";
import type { Dict } from "@/i18n";
import { useSavedBots } from "@/lib/browser-hooks";

const LINK_RE = /\/bot\/([A-Za-z0-9_-]{40,100})/;
const TOKEN_RE = /^[A-Za-z0-9_-]{40,100}$/;

/** The token in a pasted admin link (or a bare token), or null. */
function tokenFrom(link: string): string | null {
  const s = link.trim();
  return s.match(LINK_RE)?.[1] ?? (TOKEN_RE.test(s) ? s : null);
}

function hostOf(url: string | undefined): string {
  try {
    return new URL(url ?? "").host;
  } catch {
    return ""; // checked by the server
  }
}

/** One of the bots saved in this browser, or a pasted admin link (which wins when it is filled in). */
function BotChoice({ o, picked, setPicked, link, setLink }: { o: Dict["oauth"]; picked: string | null; setPicked: (t: string) => void; link: string; setLink: (v: string) => void }) {
  const bots = useSavedBots() ?? [];
  return (
    <>
      <fieldset>
        <legend className="label">{o.pick}</legend>
        {bots.length ? (
          <div className="space-y-2">
            {bots.map((b) => (
              <label key={b.token} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3">
                <input type="radio" name="bot" checked={picked === b.token && !link.trim()} onChange={() => { setPicked(b.token); setLink(""); }} />
                <span className="font-medium">{b.name}</span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{o.noBots}</p>
        )}
      </fieldset>
      <div>
        <label className="label" htmlFor="oauth-link">{o.paste}</label>
        <input id="oauth-link" className="input" autoComplete="off" placeholder={o.pastePlaceholder} value={link} onChange={(e) => setLink(e.target.value)} />
        {link.trim() && !tokenFrom(link) && <p className="mt-1 text-sm text-danger">{o.badLink}</p>}
      </div>
    </>
  );
}

/**
 * OAuth consent for the MCP connector (#357). The owner picks one of the bots saved in this browser, or pastes an admin
 * link, and allows or denies; the server answers with where to send the browser (the client's redirect URI).
 */
export function OAuthConsent({ t, query }: { t: Dict; query: Record<string, string> }) {
  const o = t.oauth;
  const [client, setClient] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qs = new URLSearchParams(query).toString();

  async function answer(approve: boolean, token?: string | null) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { "X-Admin-Token": token } : {}) },
        body: JSON.stringify({ ...query, approve }),
      });
      const data = (await res.json().catch(() => ({}))) as { redirect?: string; message?: string };
      if (res.ok && data.redirect) {
        window.location.href = data.redirect;
        return;
      }
      setError(res.status === 401 ? o.badLink : res.status === 400 ? o.invalidRequest : data.message || t.common.error);
    } catch {
      setError(t.common.error);
    }
    setBusy(false);
  }

  useEffect(() => {
    let alive = true;
    fetch(`/api/oauth/authorize?${qs}`)
      .then(async (res) => {
        if (!alive) return;
        if (!res.ok) return setInvalid(true);
        const data = (await res.json()) as { client_name: string; error: unknown };
        // A malformed request from a known client goes straight back to it with the error, as OAuth requires.
        if (data.error) return answer(false);
        setClient(data.client_name || "");
      })
      .catch(() => alive && setInvalid(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the request in the URL
  }, [qs]);

  if (invalid) {
    return (
      <div className="card mx-auto max-w-lg p-6 text-center" role="alert">
        <p>{o.invalidRequest}</p>
      </div>
    );
  }
  if (client === null) return <p className="py-10 text-center text-muted">{t.common.loading}</p>;

  const name = client || o.unknownClient;
  const pasted = link.trim() ? tokenFrom(link) : null;
  const token = pasted ?? picked;
  const host = hostOf(query.redirect_uri);

  return (
    <div className="card mx-auto max-w-lg space-y-5 p-6">
      <div>
        <h1 className="text-2xl font-bold">{f(o.title, { client: name })}</h1>
        <p className="mt-2 text-sm">{f(o.intro, { client: name })}</p>
        <p className="mt-2 text-sm text-muted">{o.can}</p>
      </div>

      <BotChoice o={o} picked={picked} setPicked={setPicked} link={link} setLink={setLink} />

      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-primary" disabled={busy || !token} onClick={() => answer(true, token)}>{busy ? o.working : o.allow}</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => answer(false)}>{o.deny}</button>
      </div>
      {host && <p className="text-xs text-muted">{f(o.redirectTo, { host })}</p>}
      <p className="text-xs text-muted">{o.revokeHint}</p>
    </div>
  );
}
