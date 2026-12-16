/**
 * True when `url`'s host is `domain` or one of its subdomains. A substring check would also accept a lookalike such as
 * `https://openrouter.ai.evil.test` or `https://evil.test/?openrouter.ai`, and the answer decides which provider key is sent.
 */
export function hostIs(url: string, domain: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return host === domain || host.endsWith(`.${domain}`);
}

export const GEMINI_HOST = "generativelanguage.googleapis.com";
export const OPENROUTER_HOST = "openrouter.ai";
