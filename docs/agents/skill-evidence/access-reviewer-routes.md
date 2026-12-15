# access-reviewer: route map of the whole API (#208)

Run on 2026-12-15 on branch `claude/quirky-pasteur-xypgn3` (main at `d12be84` plus this work), from the repository root:

```bash
node .agents/skills/access-reviewer/scripts/review-routes.mjs   # exit 0
```

## Output

| Handler | Access | Rate limit in the route |
|---|---|---|
| `GET /api/admin/[...path]` | owner token | no |
| `POST /api/admin/[...path]` | owner token | no |
| `PUT /api/admin/[...path]` | owner token | no |
| `PATCH /api/admin/[...path]` | owner token | no |
| `DELETE /api/admin/[...path]` | owner token | no |
| `GET /api/captcha` | public (reviewed: hands out a captcha challenge; the answer is checked where it is spent (demo, interview)) | no |
| `POST /api/demo` | captcha | yes |
| `POST /api/events` | public (reviewed: anonymous landing beacons; whitelisted fields only, IP hashed, rate limited per IP) | yes |
| `GET /api/health` | public (reviewed: status page data: database up/down, worker heartbeat age, queue backlog count and the AI provider name; no tenant data) | no |
| `GET /api/ical/[token]` | secret token in the URL | no |
| `POST /api/interview` | captcha | yes |
| `GET /api/live` | public (reviewed: liveness probe for Kubernetes; touches nothing) | no |
| `POST /api/mcp` | owner token | yes |
| `GET /api/mcp` | public (reviewed: returns 405 only; the MCP endpoint is POST with the owner token) | no |
| `GET /api/meta/[channelId]` | webhook verify token | no |
| `POST /api/meta/[channelId]` | webhook signature | no |
| `POST /api/notify-bot` | webhook secret header | no |
| `POST /api/pilot` | public (reviewed: pilot sign-up form; rate limited to 5 per hour per IP, stores a contact only) | yes |
| `POST /api/projects` | public (reviewed: creating a bot is the sign-up; createProjectFromRequest checks a captcha and a per-IP daily cap (production only), returns a fresh owner token) | no |
| `GET /api/ready` | public (reviewed: readiness probe for deploy smoke tests; reports only up/down) | no |
| `GET /api/serving` | public (reviewed: readiness probe for the load balancer; reports only up/draining) | no |
| `GET /api/stats` | public (reviewed: aggregate counters on the landing page, no tenant identifiers; cached 5 minutes) | no |
| `POST /api/telegram/[channelId]` | webhook secret header | no |
| `GET /api/v1/[...path]` | owner token | yes |
| `PATCH /api/v1/[...path]` | owner token | yes |
| `POST /api/viber/[channelId]` | webhook signature | no |
| `GET /api/whatsapp/[channelId]` | webhook verify token | no |
| `POST /api/whatsapp/[channelId]` | webhook signature | no |
| `GET /api/widget/[key]` | public (reviewed: the website chat a business embeds; the key is public by design, messages come only for the random session id the visitor holds (SESSION_RE, 16-64 chars), polling limited per IP in widgetMessages) | no |
| `POST /api/widget/[key]` | public (reviewed: a visitor's chat message; 40 per minute per IP in widgetSend and the kill switch) | no |

30 handlers, 30 guarded or reviewed, 0 unreviewed.

## What the skill's steps 2-5 found beyond the script

The script only sees a guard's call or header in the route file. Each guard was then followed into the code it calls:

| Guard | Followed into | Result |
|---|---|---|
| owner token | `requireProject` → `projectByToken` in `src/server/projects.ts` | token must match `^[A-Za-z0-9_-]{43,128}$` (`isWellFormedToken`), compared by its hash (`admin_token_hash`); 401 otherwise. Admin routes then pass the project to `dispatchAdmin`, which scopes by `project_id`; the IDOR tests in `tests/redteam.test.ts` cover every admin route that takes an id |
| webhook secret header (Telegram, notify bot) | `handleTelegramWebhook` in `src/server/channels/telegram-service.ts` | missing header, unknown channel or wrong secret → 401 via `safeEqual`, before the update is stored |
| webhook signature (Viber, Meta, WhatsApp) | `handleViberWebhook` in `src/server/channels/viber.ts` | HMAC-SHA256 over the raw body with the bot token, `safeEqual`, 401 when missing; the body is capped at 1 MB in the route before reading |
| secret token in the URL (iCal feed) | `src/app/api/ical/[token]/route.ts` | token shape checked (16-64 URL-safe chars) before the query; unknown token → 404, the same answer as a malformed one |
| public: `POST /api/projects` | `createProjectFromRequest` in `src/server/create-project.ts` | captcha first; per-IP daily cap only when `NODE_ENV=production` and the IP is not loopback (by design for local development) |
| public: widget | `widgetSend`, `widgetMessages` in `src/server/channels/web.ts` | 40 messages and 240 polls per minute per hashed IP; a visitor reads only the conversation of the session id they hold. The session id is the only secret, so it must stay random (it is `crypto.randomUUID()` in the browser, `src/components/widget/WidgetChat.tsx`) |

No unguarded handler and no new hole were found. Observations, not vulnerabilities:

- `/api/admin/*` has no per-IP limit in the route itself. Guessing a 43+ character random token is not practical, and the Traefik ingress applies a per-IP rate limit on both hosts (20 requests/s with a burst of 100 on the app host, 10/s with a burst of 30 on the api host; `infra/helm/slotflow/values.yaml`, `templates/ingress.yaml`), so no change is proposed.
- `GET /api/health` names the AI provider in use and the queue backlog. It is meant for the status page; it carries no tenant data.

## Limits

No requests were sent to the live cluster. The script does not prove a guard is correct, does not follow guards into called functions (they were followed by hand above, for these routes only) and does not cover pages or the worker.
