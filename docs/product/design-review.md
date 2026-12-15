# Design review: agency mode lite (gstack `/plan-design-review`)

Plan under review: approach A from [`office-hours.md`](office-hours.md), as amended by [`ceo-review.md`](ceo-review.md). Review only, no code changed. Refs #68.

gstack ran in degraded mode: the gstack designer binary was not available, so there are no generated mockups; screens are specified as ASCII wireframes instead. There is no `DESIGN.md`; the review calibrates against the existing components (`src/components/dashboard/shared.tsx`, `src/components/landing/PricingTiers.tsx`) and gstack's universal principles.

## Step 0

**Initial rating: 3/10.** The plan names four features and says what the backend stores, but not what the business owner, the agency manager or the customer sees, nor any empty, error or mobile state.

A 10 for this plan: each of the four surfaces has a wireframe with first, second and third things on screen; every state (loading, empty, error, success, changed) is named with its copy in en, kk and ru; the owner's approve page works one-handed on a phone over mobile data; nothing on the owner's page says "SlotFlow" in a way that undercuts the agency.

**Existing design to reuse.**

| Need | Reuse | Where |
|---|---|---|
| Show and copy the sign-off link | `CopyButton`, `Panel` | `shared.tsx:110,204`, as `LinkTab` does for the admin link |
| Branding switch | `Toggle` + `SaveBar` | `shared.tsx:125,142`, in `SettingsTab` |
| "Changed since approval" warning | dashboard banners (`tone: "warn"`, links to a tab) | `Dashboard.tsx:88` |
| Agency plan | fake-door card + "Join the pilot" form | `PricingTiers.tsx:51-78` |

## Passes

### Pass 1: Information architecture: 3 → 8 (after recommended fixes)

The owner's approve page is the only new screen, and its reader is not the person who built the bot. First the business name and what is being asked ("Your agency set up a chat assistant. Check the prices it will quote."), second the price list exactly as the bot sees it, third one primary button "Prices are correct" and a secondary "Something is wrong" that opens WhatsApp to the agency (a contact number the agency types into the sign-off panel; the project stores only the business's own phone today). No navigation, no SlotFlow header.

```
+--------------------------------------+
| Beauty Studio "Aru"                  |  business name, large
| Your agency set up a chat assistant. |
| Check the prices it will quote.      |
|--------------------------------------|
| Manicure with gel ......... 8,000 ₸  |  price list, read-only,
| Haircut ................... 7,000 ₸  |  "price not specified" shown
| Coloring ........... from 18,000 ₸   |  in amber, not hidden
| ...                                  |
|--------------------------------------|
| [ Prices are correct ]               |  primary, full width, 48px
|   Something is wrong                 |  secondary link
|--------------------------------------|
| Last approved: 12 Dec, 21:40         |  only after an approval
+--------------------------------------+
```

Gap: the plan's "prices and wording" is too wide for an owner on a phone. **Recommended:** approve the price list and the bot's business facts (address, hours) only; tone and prompt stay with the agency. Pending team approval (DR1).

### Pass 2: Interaction state coverage: 2 → 8

| Surface | Loading | Empty | Error | Success | Partial / changed |
|---|---|---|---|---|---|
| Approve page | server-rendered, none | "There is nothing to check yet. Your agency hasn't added prices." No button | unknown link: "This link no longer works. Ask your agency for a new one." | "Thank you. The assistant will quote these prices." plus time | 409: "Prices changed while you were reading. Here is the new list." and reload |
| Dashboard sign-off panel | existing tab spinner | "Not sent yet" + copy link | copy failed: existing `CopyButton` fallback | "Approved by the business on 12 Dec" | warn banner "Prices changed after the business approved them. Send the link again." |
| Branding toggle | existing `SaveBar` | n/a | `SaveBar` error | footer gone in the test chat | team-set only (CEO C3): toggle disabled with "Available in the agency pilot" |
| Agency pricing card | none | n/a | existing pilot form errors | existing "thank you" | n/a |

### Pass 3: User journey: 4 → 8

```
agency manager                     business owner                 customer
create bot -> add prices -> copy   open link on phone ->           writes at 22:30 ->
sign-off link -> send in WhatsApp  reads list -> "Prices are       bot quotes an approved
                                   correct"  OR "Something is      price, takes the lead
dashboard: "Approved 12 Dec" <---  wrong" -> WhatsApp to agency    (no SlotFlow footer
                                                                    on the widget)
edit a price -> warn banner -> send link again
```

The emotional moment that matters is the owner's: they see their own prices, not software. Keep the page plain and fast.

### Pass 4: AI slop risk: 6 → 8

The pricing change risks a fourth generic card in a three-column grid (`PricingTiers.tsx:51`), which breaks the layout and blurs who the plan is for. **Recommended:** a separate full-width "For agencies" row under the three cards: one sentence ("Resell an after-hours assistant to your clients"), "15,000 ₸ per client account a month", three facts (no SlotFlow footer, the business approves prices, one bot per client), and the existing "Join the pilot" button. No new claims without proof. Pending (DR2).

### Pass 5: Design system alignment: 7 → 8

No `DESIGN.md`. Everything reuses existing components and Tailwind classes; nothing new needs inventing. Recommend `/design-consultation` later, not for this feature.

### Pass 6: Responsive and accessibility: 2 → 8

- Approve page is phone-first: single column, 16px body text, full-width 48px primary button, no hover-only states.
- Price rows are a real `<table>` or `<dl>` so screen readers read name and price together.
- The success and 409 messages use `aria-live="polite"`, as the pilot form already does (`PricingTiers.tsx:70`).
- The page sets `lang` from the project's UI language (en, kk or ru) and is not indexed (`noindex`, as `my-bots` does).

### Pass 7: Unresolved design decisions

| ID | Decision | Recommendation | Status |
|---|---|---|---|
| DR1 | What the owner approves | Price list and business facts only | pending team |
| DR2 | Where the agency plan goes | Full-width row under the three cards | pending team |
| DR3 | Does the approve page show any SlotFlow mark? | None; only the business name (supports the white-label ask) | pending team |
| DR4 | "Something is wrong" action | Opens WhatsApp to the agency contact set in the sign-off panel; hidden if none | pending team |
| D1 (CEO) | Which logo the agencies meant | Ask them first | **answered:** creation page and site logo; see `ceo-review.md`, "D1 answered" |

## NOT in scope

Generated mockups (designer unavailable), agency logo upload, custom colours per agency beyond the widget's existing colour, email delivery of the sign-off link.

## Completion summary

| Pass | Before | After recommended fixes |
|---|---|---|
| 1 Information architecture | 3 | 8 |
| 2 State coverage | 2 | 8 |
| 3 Journey | 4 | 8 |
| 4 AI slop | 6 | 8 |
| 5 Design system | 7 | 8 |
| 6 Responsive and a11y | 2 | 8 |
| 7 Decisions | unscored | 4 pending, 1 open |

Overall: **3/10 → 8/10** once DR1-DR4 are approved. Not 10: no mockups were rendered, and the logo-free creation page and dashboard (D1, answered after this review) still need their own wireframes: the business name replaces the SlotFlow logo in the header, and nothing links back to slotflow.kz.
