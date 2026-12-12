# Custom skill helper scripts: evidence of real use

Issue #167. The requirement asks custom skills to ship "helper scripts". `ship-check` already had `check.sh`; `add-channel` and `add-integration` were checklists only. Each now has a read-only Node script that checks the wiring the checklist lists. Tests: `tests/skill-scripts.test.ts` (13 tests; the negative cases failed first, because the scripts did not exist).

All output below was produced by running the scripts on this repository.

## 1. On the code the skills built (Viber, #97; Airtable, #99)

```
$ node .agents/skills/add-channel/scripts/check-channel.mjs viber
ok       ChannelType
ok       channels_type_check
ok       label map CHANNEL_NAMES in booking
ok       label map CHANNEL_LABELS in google-sheets
ok       label map CHANNELS in BookingsTab
ok       label map CHANNEL_NAMES in DialogsTab
ok       adapterFor
ok       openapi
ok       ARCHITECTURE.md
ok       test file
viber: all 10 checked items are wired
```

```
$ node .agents/skills/add-integration/scripts/check-integration.mjs airtable
ok       migration
ok       PURPOSES airtable
ok       PURPOSES airtable_links
ok       module file
ok       job type
ok       worker case
ok       leadChanged hook
ok       admin routes
ok       dashboard panel
ok       strings en
ok       strings kk
ok       strings ru
ok       openapi
ok       test file
ok       CHANGELOG.md
airtable: all 15 checked items are present
```

## 2. Run on every older channel and integration (what it found)

| Command | Result |
|---|---|
| `check-channel.mjs telegram` | telegram: all 10 checked items are wired; |
| `check-channel.mjs whatsapp` | whatsapp: all 10 checked items are wired; |
| `check-channel.mjs whatsapp_qr` | whatsapp_qr: all 10 checked items are wired; |
| `check-channel.mjs instagram` | missing: test file; |
| `check-channel.mjs messenger` | missing: test file; |
| `check-channel.mjs web` | missing: label map CHANNELS in BookingsTab;missing: test file; |
| `check-channel.mjs email` | missing: label map CHANNELS in BookingsTab; |
| `check-channel.mjs instagram --test meta-messaging` | instagram: all 10 checked items are wired|
| `check-integration.mjs google-sheets --job sheets.sync --panel SheetsPanel --queue queueSheetSync --dict sheets` | google-sheets: all 14 checked items are present |
| `check-integration.mjs amocrm --job amo.sync --panel AmoPanel --queue queueAmoSync --errors amo` | amocrm: all 15 checked items are present |
| `check-integration.mjs bitrix24 --job bitrix.sync --panel BitrixPanel --queue queueBitrixSync --dict bitrix` | bitrix24: all 15 checked items are present |

What the runs showed:

- **Two false alarms I fixed in the script, not in the repo.** amoCRM and Bitrix24 connect through `POST .../connect`, not `POST integrations/<name>`; amoCRM's panel block is `amocrm` but its error codes start with `amo_`. The first run reported both as missing. The script now accepts the `/connect` route and takes `--errors`.
- **A shared test file.** Instagram and Messenger are tested in `tests/meta-messaging.test.ts`, so the name-based test-file check failed; `--test meta-messaging` covers it.
- **One real gap in the old code.** `web` and `email` are not in the `CHANNELS` map of `BookingsTab.tsx`, so a booking that came from the website chat or from email shows the raw channel name instead of "Website" or "Email" (the cell falls back to `r.channel`). The other three label maps have them. Not fixed here; it is outside this issue.

## 3. What a broken wiring looks like

The tests copy `src`, `db`, `tests` and the specs into a temp folder, remove one line, and run the script on the copy. Removing `viber: "Viber"` from `BookingsTab.tsx` gives exactly one `MISSING  label map CHANNELS in BookingsTab`, exit 1. Removing the `airtable_links` line from `PURPOSES` and renaming the `airtable` block in `kk.ts` gives `MISSING  PURPOSES airtable_links` and `MISSING  strings kk`, and `ru` stays `ok`.

## What this does not prove

- The scripts check that a name appears in the right place, not that the code there is correct. They say so in their output ("Not checked by this script: ...").
- They were written after Viber and Airtable were built, so they have not yet caught a missing step during a new build. That is the next real use.
- Only text matching is used; a line that mentions the name inside a comment would pass.
