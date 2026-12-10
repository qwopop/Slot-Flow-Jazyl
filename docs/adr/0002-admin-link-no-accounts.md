# ADR 0002: Anonymous bots managed with a secret admin link, no accounts

- Status: accepted (recorded retroactively on 2026-12-10)
- Issue: #22

## Context
The target owner is a non-technical small-business owner who will not create yet another account. Registration is the biggest drop-off point for such a product, and storing passwords adds risk and obligations.

## Decision
Creating a bot returns a 256-bit random token once; the dashboard lives at `/bot/<token>`. Only the SHA-256 hash is stored (`projects.admin_token_hash`); the token can be rotated, which invalidates the old one. Abuse is handled with a CAPTCHA, a per-IP daily creation limit, per-IP and per-bot rate limits, a daily AI quota and deletion after 90 days of inactivity.

## Alternatives considered
- **Email/password or OAuth login:** more friction at the one moment that matters; needs password reset, session management and an email provider.
- **Telegram login only:** excludes owners who do not use Telegram.

## Consequences
- Fast start, nothing to leak but a hash.
- **Losing the link means losing access** (there is no recovery); the UI tells the owner to save it. Whoever has the link has full control, so it must be treated like a password.
- Tenant isolation rests entirely on resolving the project from the token on every request; `tests/redteam.test.ts` attacks this on every route that takes an id.
