# `webapp-testing` skill: the new Viber and Airtable panels in a real browser

Skill: https://github.com/anthropics/skills/tree/main/skills/webapp-testing (Apache-2.0, commit `c82f95b`), installed in `.agents/skills/webapp-testing/`. Issue: #59; the defect it found is #103.

**Why:** the Viber channel (#97) and the Airtable integration (#99) were tested only through their server functions and routes. No test had ever rendered their dashboard panels.

**How:** the skill's pattern is "start the server with `with_server.py`, drive it with a Playwright script, read the DOM and the console". Production build (`npx next build`), the e2e seed (`e2e/seed.mts`), then `scripts/with_server.py` around [`panels.mjs`](panels.mjs). The script opens the dashboard, goes to Channels and Integrations, fills the token fields with runtime-built fake tokens, presses Connect and records alerts, console errors and screenshots.

The committed script is a path-cleaned copy (relative paths, ESM) of the one that produced the results below; the cleaned copy was syntax-checked but not re-run.

**Result**

| Check | Result |
|---|---|
| Viber panel renders under Channels, with steps, token field, Connect | pass |
| Airtable panel renders under Integrations, with three steps and three fields | pass |
| Airtable connect with no network | "Could not reach Airtable. Check the details and try again." (correct, 502) |
| Viber connect with no network | **"Viber rejected the token. Copy the bot's authentication token again." (wrong)** |
| Console errors | only the expected 400 / 502 responses |

Screenshots: [`shots/viber-after-connect.png`](shots/viber-after-connect.png), [`shots/airtable-after-connect.png`](shots/airtable-after-connect.png).

**Finding -> fix:** an owner whose token is fine would be told to copy it again whenever Viber is unreachable. Reproduced test-first and fixed in #103 (`viber_unreachable`, 502, en/kk/ru).

**Problems met while using the skill:** `with_server.py` starts `npx next start`, which left orphan server processes holding the port and ran without the app's env (the app showed its error page). Fix: start the server as `env VAR=... node node_modules/next/dist/bin/next start -p 3100`; the leftovers were killed. Not in the skill's text, so worth knowing.

**Not verified:** the panels against the live Viber and Airtable services (no accounts); layout on a phone.
