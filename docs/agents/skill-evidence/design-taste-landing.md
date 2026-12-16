# design-taste-frontend on the landing page (#254)

> **Status (2026-12-16):** this redesign (PR #255, follow-up #256) was taken off `main` at the product owner's request (#259). Below the new first screen (#257) the landing page is back to its earlier version. The redesign is kept on the branches `feature/landing-redesign` and `fix/kk-hero-lines`; the audit and screenshots below still show how the skill was used.

## Design read
B2B landing for small-business owners in Kazakhstan, mostly on phones: plain and trustworthy, built around the product's one claim (it answers at night). Existing brand green and logo kept.

## Audit findings and what changed
| Found | Changed |
|---|---|
| Six-line headline | Two short sentences, two lines on desktop |
| Three identical icon cards under the hero | A 24-hour strip showing the hours when nobody is at work |
| A label above almost every section | Removed |
| "Dashboard screenshot" drawn with boxes | Real niche photo |
| Eight equal niche cards | 2 large + 6 small |
| "Create bot" button cut off on a 390 px phone | Fits; the wordmark hides below 420 px |

## Where the skill was not followed
No dark mode (the whole app is light-only, out of scope), existing hand-drawn check and channel icons were not replaced with an icon library, and em dashes remain in FAQ and demo texts.

| Before | After |
|---|---|
| ![before](landing-before.jpg) | ![after](landing-after.jpg) |
