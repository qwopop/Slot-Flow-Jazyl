# gstack: proper install (#67)

**Date:** 15 December 2026. **Source:** https://github.com/garrytan/gstack (MIT), commit `00a8d7d`, version 1.111.7.0, `stable` update channel.

## How it was installed

The official Claude Code route from gstack's README, not a copy of its files:

```bash
git clone --single-branch --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --pack design --no-browser --no-plan-tune-hooks
```

- `--pack design` adds `/plan-design-review` to the default Core-10 (`/office-hours`, `/plan-ceo-review`, `/plan-eng-review`, `/review`, `/qa`, ...): 17 skills.
- `--no-browser` skips the Chromium download; the browser skills (`/qa`, `/browse`) need `./setup` without the flag.
- `--no-plan-tune-hooks` leaves out the optional AskUserQuestion hooks. The default destructive-command guard and timeline hooks were registered.

Team mode (`optional`) was then initialised with `~/.claude/skills/gstack/bin/gstack-team-init optional`, which added the gstack section at the end of [`CLAUDE.md`](../../../CLAUDE.md). It suggests the install to each developer once and blocks nobody.

## For each teammate

```bash
git clone --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --team --pack design
```

Then restart Claude Code; the skills appear in its list. Check with `~/.claude/skills/gstack/bin/gstack-doctor`.

## Doctor output

```text
gstack doctor 1.111.7.0
ok              install root    /root/.claude/skills/gstack: claude global current (1.111.7.0)
ok              rescue refs     none in /root/.claude/skills/gstack
ok              state root      /root/.gstack durable=yes (selected by default)
ok              bun             1.4.4 at /root/.bun/bin/bun (floor 1.3.3, tested 1.4.2)
ok              hooks           20 hook(s) parse
not configured  codex           Codex CLI not installed; outside reviews in /review, /ship, /autoplan and /codex have no Codex coverage
                                fix: npm install -g @openai/codex, then codex login
not configured  artifacts sync  off; cross-machine artifacts sync is unavailable
                                fix: /root/.claude/skills/gstack/bin/gstack-artifacts-init
ok              browse bundle   browse/dist built
ok              binaries        find-browse, design, pdf, gstack-global-discover launch (4 of 4)
ok              claude code     2.1.347 (Claude Code) at /opt/node22/bin/claude
ok              session journal largest of 1: 7.2 MiB
ok              guard log       no guard decisions logged
ok              CLAUDE.md       no gstack section lists skills (/home/user/Slot-Flow-Jazyl/CLAUDE.md)
11 ok, 0 warn, 2 not configured, 0 fail
```

The two "not configured" rows are optional (Codex second-opinion reviews, cross-machine sync).

## Status

```text
gstack installs (registry: ~/.gstack/installs.tsv):
  HOST      TIER             SCOPE    RESULT     VERSION                     DESTINATION  (source)
  claude    full             global   current    1.111.7.0                   ~/.claude/skills  (source: ~/.claude/skills/gstack)
Install checks:
  claude global: router is a real file; section links: 92 checked, all resolve
Claude skill overlay:
  ~/.claude/skills: claude (default, committed render)
Codex: not installed (codex_reviews=enabled; outside reviews in /review, /ship, /autoplan and /codex need it)
Readiness check: /root/.claude/skills/gstack/bin/gstack-doctor
```

## Earlier use

The product reviews of 15 December (`docs/product/office-hours.md`, `ceo-review.md`, `design-review.md`, `eng-review.md`) were run before this install, from a clone of gstack commit `f0b7675` without its helper scripts. The skill texts were the same; the helpers (telemetry, session timeline, designer binary) were not used.
