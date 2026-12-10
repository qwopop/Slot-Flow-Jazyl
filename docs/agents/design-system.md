# Design system

Read for anything touching the UI (`src/components/`, `src/app/`) so it does not drift between sessions.

- Tailwind v4 tokens live in `src/app/globals.css` (`@theme`): `page` #f6f7f9, `ink` #0f172a, `muted` #5b6475, `line` #e3e7ee, `brand` #0e7c66 (`brand-dark`, `brand-soft`), `accent` #f59e0b, `danger` #dc2626. Use the tokens, not raw hex
- Font: Onest (`--font-sans`). Card radius `--radius-card` (1.25rem)
- Utilities to reuse: `container-x`, `card`, `card-soft`; dashboard building blocks are in `src/components/dashboard/shared.tsx` and `icons.tsx`
- Dashboard tabs follow the existing `*Tab.tsx` pattern; integrations get a panel in `IntegrationsTab.tsx`
- Respect `prefers-reduced-motion` (already handled globally)
- Every user-facing string comes from `src/i18n/dictionaries/` in en, kk and ru; Kazakh and Russian strings are longer than English, check wrapping
- UI changes attach a screenshot to the PR (see `.github/pull_request_template.md`)
