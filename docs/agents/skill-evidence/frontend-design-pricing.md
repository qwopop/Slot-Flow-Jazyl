# `frontend-design` skill: the pricing fake door at phone width

Skill: https://github.com/anthropics/skills/tree/main/skills/frontend-design (Apache-2.0, commit `c82f95b`), installed in `.agents/skills/frontend-design/`. Issue: #106. Screen: `src/components/landing/PricingTiers.tsx` (#38).

**How the skill was used.** Its brief is about distinctive visual direction, but its closing section is a quality floor ("responsive down to mobile, visible keyboard focus, visually accessible"; "motion that answers a person's action is welcome when it shows what changed"; "restraint ... remove one accessory"). I used that floor as a review checklist on the real screen at 390 px width, driven by the `webapp-testing` pattern ([`pricing-phone.mjs`](pricing-phone.mjs)). I did **not** re-theme the page: the skill itself says to spend boldness in one place, and the landing page's identity is not what this issue is about.

| Check (390 px wide) | Before | After |
|---|---|---|
| Where the form is after pressing "Join the pilot" | below all three cards, off-screen (`form visible in viewport: false`) | scrolled into view, centred |
| Keyboard focus | stays on the plan button (`BUTTON`) | in the contact field (`pilot-contact`) |
| Chosen plan exposed to assistive tech | no (`aria-pressed` absent) | `aria-pressed="true"` on the chosen plan, `aria-controls="pilot-form"` |
| Motion | none | smooth scroll, `auto` when the visitor prefers reduced motion |
| New strings / visual changes | - | none |

Screenshots: [before](shots/pricing-phone-before.png), [after](shots/pricing-phone-after.png) (the focus ring is visible on the field).

**Test first:** `e2e/app.spec.ts` "a click on a paid plan ..." gained three assertions (focus in `#pilot-contact`, `aria-pressed` true / false); they failed (`unexpected value "inactive"`) before the change and pass after (12/12 e2e tests).

**Left alone, noted:** both paid buttons say "Join the pilot", so the buttons alone do not say which plan they belong to (the card heading does, and `aria-pressed` now tells which is chosen). Changing the copy needs the three-language dictionaries and a product decision.
**Not verified:** screen reader output (no reader available here); tablet and desktop widths beyond the existing e2e.
