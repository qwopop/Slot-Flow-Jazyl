# Presentation deliverables

| File | Status | Still needed |
|---|---|---|
| `final_presentation.pdf` | built from `deck.html`, 10 slides (#79); demo feature chosen 15 Dec: the after-hours lead answered with the approved price in Kazakh and Russian, then booked (slide 7) | Rehearse the demo on dev.slotflow.kz and the whole deck under 7 minutes; add cluster load tiers to slide 9 when they exist. |
| `product-info.md` | written (#78) | Fake-door numbers from production; feedback-to-ship cycles once they happen. |
| `dev-info.md` | written (#66) | 4 real orchestrator runs added (1 PR, 3 escalations, $8.30/feature, #61). Phone-triggered issues and merged PRs (#287 to PR #342, #299 to PR #349) added (#62). Still: Telegram chat screenshots. |
| `infra-info.md` | written (#58) | Cluster load tiers 50K-100K with Grafana screenshots (#55), the game-day phone-alert and AI-outage scenarios (#56; the prod postmortem is done). |

Nothing here is filled with placeholder evidence on purpose: an empty section is honest, an invented screenshot is not. Each file says what is still missing.

## Rebuilding the deck

Edit `deck.html` (plain HTML and CSS, one `<section class="slide">` per 16:9 slide), then print it to PDF with the Chromium that Playwright uses:

```bash
node -e "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('file://'+process.cwd()+'/presentation/deck.html');await p.pdf({path:'presentation/final_presentation.pdf',width:'1280px',height:'720px',printBackground:true});await b.close()})()"
```

Or open `deck.html` in Chrome and print with "Background graphics" on and margins set to none.

Timing for 7 minutes: slides 2-4 product (about 2 min), 5-6 architecture and process (about 1.5 min), 7 live demo (about 2 min), 8-9 infrastructure and load (about 1.5 min); slide 10 only if time remains.
