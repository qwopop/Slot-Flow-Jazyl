# Commit to issue map

Every change counts only if it is traceable to a labeled issue (`CLAUDE.md`, rule 1). Most commits say `Closes #n` or `Refs #n`, and every merge commit names its pull request. This file covers the rest: the **151** commits on `main` whose subject has no `#n` (checked on 2026-12-15 at `d12be84`, 151 of 209 commits). From now on every commit and PR references its issue, so this list does not grow.

## How it was built

1. `git log origin/main --format='%h %s'`, keeping subjects without `#<digits>`.
2. For each commit, GitHub's `commits/{sha}/pulls` API gives the pull request that merged it; the issues are the ones that PR's title or body closes or refers to (`Closes`, `Fixes`, `Refs #n`).
3. For a commit pushed without a pull request: an issue whose body quotes the commit's hash.
4. Otherwise, a match by name with an issue migrated from the earlier `qwopop/slot-flow` repository (`migrated` label, #136 to #162), whose title restates the commit subject. This is a judgement from the titles, marked as such.
5. Anything left is listed as **no issue found**: it was not given an issue, and nothing here invents one.

Summary: 74 through a pull request, 5 quoted by an issue, 12 matched by title, 60 with no issue.

## 1. Merged through a pull request (74)

| Commit | Date | Subject | PR | Issues |
|---|---|---|---|---|
| `ce9deff` | 2026-12-15 | Pin the clock in the two rate-limit tests | #203 | #67, #204 |
| `38b1a00` | 2026-12-15 | Install gstack with its own setup and record it | #203 | #67, #204 |
| `28c4c37` | 2026-12-15 | Keep replicas in rotation during a database failover | #202 | #199 |
| `c75517f` | 2026-12-15 | Record the terms of the 4 signed letters of intent | #201 | #200 |
| `f25a81e` | 2026-12-15 | Add the SSL Labs A+ proof for the prod host | #198 | #197 |
| `065b767` | 2026-12-15 | Write the interview synthesis and correct two overstated counts | #193 | #67, #68, #70, #71 |
| `4be6562` | 2026-12-15 | Record the interviewers' answers and widen the agency white-label | #193 | #67, #68, #70, #71 |
| `932239e` | 2026-12-15 | Serve the apex slotflow.kz with a permanent redirect to the app host | #196 | #195 |
| `79d1c10` | 2026-12-15 | Correct the interview log: no client has paid for a pilot | #193 | #67, #68, #70, #71 |
| `79cd1cd` | 2026-12-15 | Separate stated prices from backed ones in the interview log | #193 | #67, #68, #70, #71 |
| `3b9fa0e` | 2026-12-15 | Record the first load tiers, measured on one local machine | #194 | #55 |
| `7e5cf64` | 2026-12-15 | Add a workflow that runs one load tier on dev from inside the cluster | #194 | #55 |
| `5a84b57` | 2026-12-15 | State what office hours changed in our framing | #193 | #67, #68, #70, #71 |
| `c727f14` | 2026-12-15 | Record the agency buyer and the review cuts in the PRD | #193 | #67, #68, #70, #71 |
| `1026c6c` | 2026-12-15 | Add gstack CEO, design and engineering reviews of agency mode lite | #193 | #67, #68, #70, #71 |
| `a6b8cff` | 2026-12-15 | Log 18 agency interviews and the gstack office-hours session | #193 | #67, #68, #70, #71 |
| `acd285b` | 2026-12-15 | README: dev is live at dev.slotflow.kz | #192 | #191 |
| `d3cbf63` | 2026-12-15 | Point dev, prod, API and Grafana at slotflow.kz | #190 | #189 |
| `5874ee5` | 2026-12-15 | Remove npm, npx and corepack from the runtime images | #188 | #187 |
| `b6b6647` | 2026-12-15 | Send orchestrator/ to the image build so the worker can bundle the On-Call responder | #186 | #185 |
| `f91d88a` | 2026-12-15 | Trust GitHub's id-based OIDC subject for the deploy and plan identities | #184 | #183 |
| `66fe701` | 2026-12-15 | Build, scan and deploy with keyless sign-in and automatic rollback | #182 | #47 |
| `a370ba1` | 2026-12-15 | Default AKS to a supported Kubernetes version and a node size that has capacity | #180 | #177 |
| `8cfc17c` | 2026-12-15 | Allow the Terraform placeholder token in the secret scan | #176 | #175 |
| `b546f28` | 2026-12-15 | Plan without a Cloudflare token while the domain is not bought | #176 | #175 |
| `b099e4a` | 2026-12-15 | Let the Terraform provider reach storage accounts that have shared keys disabled | #176 | #175 |
| `9a8e127` | 2026-12-15 | State exactly what exists and what does not in the README status table | #174 | #173 |
| `444413f` | 2026-12-12 | Add spec diff, security scan and e2e screenshots to orchestrator PRs | #172 | #171 |
| `7079f20` | 2026-12-12 | Name the web and email channels in the Bookings tab | #170 | #169 |
| `600999a` | 2026-12-12 | Add wiring-check helper scripts to the add-channel and add-integration skills | #168 | #167 |
| `50f5d8a` | 2026-12-12 | Version the specs and fail CI on an unversioned change | #166 | #165 |
| `4de4473` | 2026-12-12 | Add the browser end-to-end suite to the orchestrator's automated proof | #164 | #163 |
| `755fc83` | 2026-12-12 | Make the FAQ slide evenly eased instead of snapping | #135 | #134 |
| `464674d` | 2026-12-12 | Make the FAQ answers slide open and shut | #133 | #132 |
| `ed6fe95` | 2026-12-12 | Add a round link icon to the admin-link card on My bots | #131 | #130 |
| `2b16da1` | 2026-12-12 | Use the real WhatsApp, Telegram and Instagram logos on the contact card | #129 | #128 |
| `1a5db2f` | 2026-12-12 | Add a round icon to every FAQ question | #127 | #126 |
| `ae0ad86` | 2026-12-12 | Add a contact card and footer links: WhatsApp, Telegram, Instagram, phone | #125 | #124 |
| `f5eab3d` | 2026-12-12 | Fix duplicate visitor message in the website chat widget | #123 | #122 |
| `b37cd09` | 2026-12-12 | Add npm run ai:check to show why an AI model call fails | #121 | #120 |
| `71885f6` | 2026-12-12 | Make the widget rate-limit test independent of the wall clock | #119 | #118 |
| `efefb9e` | 2026-12-12 | Show the loading logo on page navigation and on slow actions | #117 | #114, #116 |
| `9604aca` | 2026-12-12 | Show the brand logo turning like a coin while data loads | #115 | #112, #114 |
| `4d780a6` | 2026-12-12 | Replace the logo and favicon with the new brand icon | #113 | #112 |
| `ad13361` | 2026-12-12 | Add interview log, kill-gate report and outreach kit for product evidence | #111 | #70, #110 |
| `4a84b10` | 2026-12-12 | Use skill-creator on the custom skills; point CLAUDE.md at them | #109 | #59, #60, #108 |
| `7fb79db` | 2026-12-12 | Move focus to the pilot form and expose the chosen plan (frontend-design review) | #107 | #59, #106 |
| `c11bd8d` | 2026-12-12 | Fix Viber unreachable error, MCP metadata and paging; use webapp-testing and mcp-builder skills | #105 | #59, #103, #104 |
| `78f7982` | 2026-12-12 | Fix two Viber defects found by code review, and install six open-source skills | #102 | #59, #101 |
| `5dcf3ef` | 2026-12-12 | Add the Airtable integration, built with the add-integration skill | #100 | #99 |
| `8b9fa9f` | 2026-12-12 | Add the Viber channel, built with the add-channel skill | #98 | #97 |
| `63e0523` | 2026-12-12 | Decide to keep the queue, rate limits and caching in Postgres, with measurements | #96 | #41 |
| `627a951` | 2026-12-12 | Add the FinOps model: idle baseline, load-test peak, savings strategy | #95 | #57 |
| `717d121` | 2026-12-12 | Stop exporting QaReport, nothing outside types.ts uses it | #94 | #64, #65 |
| `5b2d7e1` | 2026-12-12 | Prove bug fixes with the test written first, and make the red-team review a graph node | #94 | #64, #65 |
| `0e16190` | 2026-12-12 | Add the AI On-Call Responder for production alerts | #93 | #63 |
| `100cbee` | 2026-12-12 | Add fake-door pricing, the acquisition funnel and the widget growth link | #92 | #38, #39, #40 |
| `70bf02f` | 2026-12-12 | Rotate through seeded tenants instead of picking one at random | #91 | #54 |
| `28ce3ae` | 2026-12-12 | Pick webhook texts deterministically instead of with Math.random | #91 | #54 |
| `b911449` | 2026-12-12 | Use a deterministic Telegram chat id in the webhook persona | #91 | #54 |
| `e6999e3` | 2026-12-12 | Add a configurable k6 user-interaction load simulator | #91 | #54 |
| `29250f4` | 2026-12-11 | Tell the app which environment it runs in and add a load-test overlay | #87 | #44, #45, #49, #51 |
| `74bbabf` | 2026-12-11 | Back up Postgres continuously and prove a point-in-time restore | #87 | #44, #45, #49, #51 |
| `0aec64b` | 2026-12-11 | Let the metrics exporter read queue and heartbeat columns | #90 | #89 |
| `bedc102` | 2026-12-11 | Add a load-test mode with fake external APIs and seeded test tenants | #88 | #37 |
| `1bff594` | 2026-12-11 | Close the Azure data planes and the AKS API to the internet | #87 | #44, #45, #49, #51 |
| `d970cac` | 2026-12-11 | Deploy SlotFlow on Kubernetes with Postgres, edge, observability and Terraform | #87 | #44, #45, #49, #51 |
| `3f548e5` | 2026-12-11 | End new files with a newline | #84 | #36 |
| `b7a32fe` | 2026-12-11 | End new files with a newline | #86 | #34, #35 |
| `41b1e68` | 2026-12-11 | Trace requests through the queue and correlate logs with trace ids | #86 | #34, #35 |
| `d86afed` | 2026-12-11 | Build web and worker container images | #85 | #32 |
| `cd4903c` | 2026-12-11 | Make the connection pool configurable for PgBouncer transaction mode | #84 | #36 |
| `f9e8309` | 2026-12-11 | Wait for the reply in the WhatsApp QR tests instead of one drain | #83 | #82 |
| `b8689bb` | 2026-12-11 | Add liveness and readiness probes and graceful shutdown | #81 | #33 |

## 2. Pushed directly, quoted by an issue (5)

| Commit | Date | Subject | Issues that quote the hash |
|---|---|---|---|
| `a5b89da` | 2026-12-10 | Make the DATA_MODEL generator independent of database collation | #144, #145 |
| `0453943` | 2026-12-10 | Type every dashboard read endpoint in the OpenAPI contract | #143 |
| `52a9b80` | 2026-12-10 | Encrypt the Google Sheets script URL and secret at rest | #139, #141 |
| `9408a72` | 2026-12-10 | Serialize booking check and insert per project | #139, #140 |
| `72c55fe` | 2026-12-10 | Write ARCHITECTURE.md and a generated, test-guarded DATA_MODEL.md | #139 |

## 3. Pushed directly, matched by title to a migrated issue (12)

| Commit | Date | Subject | Issue (title match) |
|---|---|---|---|
| `4c667bf` | 2026-12-11 | Map course deliverables in the README and add the changelog pointer | #162 |
| `6ae4a74` | 2026-12-11 | Add Playwright browser end-to-end tests and a CI job | #161 |
| `f184163` | 2026-12-10 | Add competitive teardown with kill and pivot criteria | #160 |
| `0b259d7` | 2026-12-10 | Add unit economics model, anti-wrapper proof, skills inventory, presentation checklist | #158, #159 |
| `67fc683` | 2026-12-10 | Add agent orchestrator with explicit graph and phone (Telegram) trigger | #156, #157 |
| `1f93349` | 2026-12-10 | Add the PRD and six architecture decision records | #155 |
| `d63e922` | 2026-12-10 | Add deterministic AI evals with a golden dataset | #151 |
| `2fe6698` | 2026-12-10 | Add anti-slop quality gates: complexity ratchet, knip, Semgrep | #150 |
| `faedbf1` | 2026-12-10 | Add a red-team security suite and fix the three holes it found | #149 |
| `7932402` | 2026-12-10 | Add retries with backoff and a circuit breaker to external API calls | #148 |
| `c974822` | 2026-12-10 | Add three custom agent skills: ship-check, add-integration, add-channel | #146 |
| `6fef12d` | 2026-12-10 | Add the customer discovery interview script | #147 |

## 4. No issue found (60)

These were pushed straight to `main` on 10 December, before the project tracked work in issues (the first issue here was opened on 11 December) and before `main` was protected (#31). They built the first version of the product: schema, queue, engine, channels, integrations, landing page and dashboard. They stay without an issue; the requirement is met from 11 December on.

| Commit | Date | Subject |
|---|---|---|
| `90eda54` | 2026-12-10 | Fix CI typecheck on a fresh checkout: generate Next route types first |
| `bc7412d` | 2026-12-10 | Add GitHub workflow scaffolding: labels, issue/PR templates, gitleaks CI, docs skeleton |
| `a5fadc1` | 2026-12-10 | Knowledge base: click-or-drag upload area instead of the plain file input |
| `5619412` | 2026-12-10 | Hide OpenAI models from the picker when no OpenAI key is available |
| `05de499` | 2026-12-10 | Merge multi-provider models (OpenRouter free models, Groq, Gemini) with automatic fallback |
| `b9804d5` | 2026-12-10 | Merge all session work (channels, integrations, exports, dashboard redesign) into this branch |
| `934cf0a` | 2026-12-10 | Add Gemini, OpenRouter and Groq providers with automatic model fallback |
| `c8391d9` | 2026-12-10 | Shorten long sidebar labels in Russian and Kazakh |
| `7951373` | 2026-12-10 | Add Bitrix24 integration |
| `62cfaa1` | 2026-12-10 | Add amoCRM integration |
| `04d3ed6` | 2026-12-10 | Export bookings as a formatted Excel file too |
| `a9bfa87` | 2026-12-10 | Export leads as a formatted Excel file instead of a raw CSV |
| `aea9b5e` | 2026-12-10 | Redesign the bot dashboard: icon sidebar, soft cards, new Dialogs list |
| `1c945b7` | 2026-12-10 | Make the Telegram notification bot work on localhost |
| `e58c472` | 2026-12-10 | Add Google Sheets integration for leads |
| `193b95c` | 2026-12-10 | Add WhatsApp personal-number channel (linked device via QR code) |
| `b4deb8f` | 2026-12-10 | Add Instagram and Facebook Messenger channels (Meta Graph API) |
| `1fb20c7` | 2026-12-10 | Add WhatsApp channel (official Cloud API) |
| `750c4b6` | 2026-12-10 | Add email channel (IMAP polling + SMTP replies) |
| `f86e7a4` | 2026-12-10 | Website chat panel: handle 'not enabled yet' response (fixes crash and empty embed code); add regression test |
| `d3b7e80` | 2026-12-10 | Website chat widget: embeddable chat channel (widget.js, public API, dashboard panel, tests) |
| `f657d6c` | 2026-12-10 | Dialogs: chat scrolls inside a fixed-height panel, input stays visible, auto-scroll to newest message |
| `f733c37` | 2026-12-10 | Dashboard performance: lazy-load tabs, silent background refresh, pause polling in hidden tab |
| `fd266df` | 2026-12-10 | Booking: list free times as HH:MM-HH:MM, one per line |
| `8a11fcd` | 2026-12-10 | Worker: load .env.local before .env, matching Next.js precedence |
| `ad75bcf` | 2026-12-10 | Settings: list server default/current model in the model dropdown |
| `c93d40c` | 2026-12-10 | OpenRouter: bigger token budget for reasoning models, knowledge search fails soft, document free model |
| `59befba` | 2026-12-10 | Allow DEFAULT_MODEL outside the built-in list (OpenRouter ids); document OpenRouter setup |
| `5b89096` | 2026-12-10 | Leads: capture bare name+phone messages, edit name/phone/request in dashboard |
| `3ecfd3d` | 2026-12-10 | Bot creation cap: skip loopback IPs, allow 0 to disable |
| `56b8953` | 2026-12-10 | Bot creation: no daily cap in dev, refund quota on failure, default cap 20 |
| `1605721` | 2026-12-10 | Hero reveal: keep animation running when OS reduce-motion is on |
| `97781ac` | 2026-12-10 | Refund bot-creation quota on failure and raise default daily cap to 20 |
| `9638b8c` | 2026-12-10 | Telegram polling mode: works on localhost without a public URL |
| `303bf47` | 2026-12-10 | Review step: instruction window and services panel with two boxes per row and an add row |
| `0889bfd` | 2026-12-10 | Landing demo: bot-for label, lead card, 'build this bot' hands the business to the interview chat |
| `e1caacb` | 2026-12-10 | Gemini: use current model ids (verified against the live API) |
| `987df95` | 2026-12-10 | Create bot as a chat interview: questions, live card, build from answers; Gemini-ready |
| `2221f61` | 2026-12-10 | Hide the page scrollbar (scrolling still works) |
| `c314f8c` | 2026-12-10 | Niches: trim the list to 25 |
| `775e47b` | 2026-12-10 | Niche cards: title turns green with centre-out underline on hover |
| `66acedb` | 2026-12-10 | Niches: photo cards with title and description |
| `9f4b488` | 2026-12-10 | Typography: Onest (Cyrillic/Kazakh) site font, hero headline with heavy keywords |
| `9df66dc` | 2026-12-10 | Header: per-link underline grows from the centre outward, softer easing |
| `8289844` | 2026-12-10 | Header: gliding hover pill and line under the menu links |
| `bf4d9ca` | 2026-12-10 | Hero: word-by-word rise reveal with soft staggered fade-in for the rest |
| `7cc71ce` | 2026-12-10 | Landing: restyle remaining sections (lighter type, line ticks, flat surfaces, calmer hovers) |
| `edf35ec` | 2026-12-10 | Landing: calmer type, hero with channel rail and feature strip, solid header |
| `9a52bdb` | 2026-12-10 | Bookings table and richer owner notification; no payments |
| `29ce5f8` | 2026-12-10 | Landing phone chat: messenger-style design |
| `a7339d1` | 2026-12-10 | Landing phone: 3D frame, typing dots, live input, click-to-pause |
| `0b7a425` | 2026-12-10 | Landing: animated phone demo, dark live-numbers strip, integration pills; drop testimonial cards |
| `83576bc` | 2026-12-10 | Create wizard: tenge-only price input, website research, exam-prep niche |
| `caf24b1` | 2026-12-10 | Run dashboard project queries in parallel and keep DB connections open longer |
| `c222174` | 2026-12-10 | README, seed and notification-bot setup scripts, CI, lint-clean browser state hooks, honest channel copy |
| `a5afa15` | 2026-12-10 | MCP connector with owner-confirmed messaging, REST API v1, sitemap, robots and Open Graph images |
| `40e14cb` | 2026-12-10 | Create wizard, My bots, niche pages and content pages in three languages |
| `0cecee3` | 2026-12-10 | API routes, three-language i18n, landing page and owner dashboard |
| `62a746c` | 2026-12-10 | Engine tests: quota, RAG, booking, language, crypto, captcha, time zones |
| `546a78e` | 2026-12-10 | Foundation: schema, queue, LLM providers, core message pipeline with tests |
