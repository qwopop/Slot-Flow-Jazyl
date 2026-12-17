# Darken hero CTA button for 4.5:1 text contrast on landing page

Issue #299

# Spec: Hero CTA button contrast (#299)

## Problem

The request is to darken the hero's primary button "so it is easier to see on a phone", with text at 4.5:1 or better. I read `NightHero.tsx:96-113` and `tests/landing-hero.test.ts`. The premise does not hold.

| Pair | Today | Meets 4.5:1 text / 3:1 non-text? |
|---|---|---|
| Primary text `#0A4A3C` on its `bg-white` fill | about 10:1 | Yes |
| Primary hover text on `hover:bg-[#E6F2EE]` | about 8.8:1 | Yes |
| White fill against the `#0E1440` sky | about 17.6:1 | Yes |

- The button is already the brightest element in the hero.
- A dark fill such as `#0a5d4d` would sit at about 2.2:1 against the sky. It would also look weaker than the translucent demo pill (`bg-white/16`, white text, white ring).
- So the change as written would make the button harder to see on a phone, not easier.
- Nothing in the issue records a measured failure. The part of the sky or skyline artwork behind the button on a phone has not been checked.

## Decision needed from the owner

This spec re-scopes the issue to lock in what already passes. Darkening is held back until there is evidence. If the owner confirms a real failure, for example a screenshot where the white pill blends into a light region of the artwork, the conditional path under Scope applies.

## Scope

1. A regression guard in `tests/landing-hero.test.ts` that measures the primary hero button's contrast from the real markup.
2. No change to `NightHero.tsx`, `globals.css` or any dictionary while the measurements pass.
3. **Conditional, only if the owner supplies evidence of failure.** Recolour the primary fill to a specific hex. It must keep at least 3:1 against the sky, or carry `ring-2 ring-white/70`. Its white text must stay at 4.5:1 or better, and the primary must stay visually dominant over the demo pill.

## Out of scope

- The demo button, the headline, the subtitle, the skyline artwork and the header.
- Any new locale strings, API, data, contract or migration change.
- Screenshot or visual-regression infrastructure. Phone visibility is checked by hand and recorded in the PR (AC6).
- The `.sf-hero-cta` layout rule in `globals.css`. It sets margin only, so it does not touch colour.

## Acceptance criteria

1. **Text contrast.** The primary link's text colour against its default fill is 4.5:1 or better. Today `#0A4A3C` on `white` is about 10:1.
2. **Hover contrast.** The text colour against the `hover:bg-[…]` fill is 4.5:1 or better. Today `#E6F2EE` gives about 8.8:1.
3. **Fill against sky.** The primary default fill against the hero sky (`#0E1440`, read from the `sf-hero` section's `bg-[#…]`) is 3:1 or better. Today it is about 17.6:1.
4. **Focus outline.** The class list keeps `focus-visible:outline-3`, `focus-visible:outline-offset-3` and `focus-visible:outline-[#2E9BFF]`. `#2E9BFF` against the sky is 3:1 or better.
5. **Nothing else changes.** The demo link's class string equals a documented constant copied from `NightHero.tsx:110` at the time of this change. The hero, header and below-the-fold tests pass unchanged.
6. **Phone sign-off, manual.** The PR description records a 390 px-wide look at the hero in all three locales. It names what sits behind the button and states the measured ratio. A conditional-path change needs this evidence before merge.
7. **Parser is loud.** If the primary link, its fill, its text colour or the sky colour cannot be found, the test fails with a clear message. It never passes vacuously.

## Test plan

New `describe("hero CTA contrast (#299)")` in `tests/landing-hero.test.ts`. It reuses the existing `hero()` helper and the `lum` and `hex` logic from the #261 test, extracted into small shared helpers.

| AC | Proof |
|---|---|
| 1, 2, 3 | New test. It finds the link with `href="/en/create"` and parses its classes with anchored regexes: `(?<![:\w-])bg-\[(#[0-9A-Fa-f]{6})\]`, `hover:bg-\[(#…)\]` and `(?<![:\w-])text-\[(#…)\]`. It also maps the named colours `bg-white` and `text-white` to `#FFFFFF`. It then computes WCAG ratios against 4.5 and 3. |
| 4 | New test. It asserts the three focus classes are present and computes the ratio of `#2E9BFF` to the sky. |
| 5 | New test. It compares the demo link's classes to the constant, so any unrelated edit to that link is a deliberate update. The existing `landing hero (#257)`, `header frame` and `#259`/`#263` suites prove nothing else moved. |
| 7 | New test. It asserts each regex match exists before computing anything, and the failure message names the missing part. |
| Locales | `it.each(locales)` runs the checks per locale. The classes are shared, so this is a cheap smoke check and not extra coverage. |
| 6 | Manual, recorded in the PR. |

The full gate is `npm run typecheck`, `npm run lint`, `npm run knip` and `npm test`. `api:check`, `i18n:check` and the data-model check are unaffected.

## Conditional path (only with owner evidence)

- Replace the AC1–3 numbers with the new fill's measured values, and keep the thresholds.
- Add a criterion that the primary's fill-to-sky contrast is at least 3:1, or the class list contains `ring-2` and `ring-white/70`, with the ring colour contrast asserted against the sky.
- Add a criterion that the primary is not dimmer than the demo pill, comparing luminance or contrast against the sky. `ring-0` and `ring-transparent` do not count.
- A dark-green fill with white text at `#0a5d4d` is about 2.2:1 against the sky and fails the 3:1 rule, so it needs the ring.
