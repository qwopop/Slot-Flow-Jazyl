# `skill-creator` skill: do our custom skills get picked?

Skill: https://github.com/anthropics/skills/tree/main/skills/skill-creator (Apache-2.0, commit `c82f95b`), installed in `.agents/skills/skill-creator/` (SKILL.md, licence and the scripts used: `quick_validate.py`, `run_eval.py`, `utils.py`). Issue: #108.

## 1. Validation
`quick_validate.py` on all 13 skills under `.agents/skills/` (3 custom, 10 installed): all pass ("Skill is valid!").

## 2. Trigger eval for `add-channel`
The skill says the description is "the primary mechanism" that makes an agent use a skill and that agents tend to under-trigger. `run_eval.py` runs each query through real `claude -p` sessions (Claude Code 2.1.346) and counts how often the skill is consulted. Eval set: [`trigger-evals/add-channel.json`](trigger-evals/add-channel.json), 12 queries (6 should trigger, 6 near-misses such as "fix the Viber error message" or "add Notion sync"), 2 runs each. Written by me, not reviewed by the team (the skill's step 2 asks for a human review).

| | Description | Should-trigger runs that fired | Near-miss runs that fired | Queries passed |
|---|---|---|---|---|
| Baseline | "Add a new messenger or inbound channel (like Telegram, WhatsApp, Instagram, email) ... Use when asked to connect a new place customers write from." | 1 of 12 | 0 of 12 | 7 of 12 |
| Rewritten (more concrete, "make sure to use ... even if the user only names the platform", explicit "not for") | see the SKILL.md frontmatter | 2 of 12 | 0 of 12 | 8 of 12 |

Raw output: [`add-channel.before.json`](trigger-evals/add-channel.before.json), [`add-channel.after.json`](trigger-evals/add-channel.after.json).

## What this means
- The honest result: the agent **rarely consults this skill on its own** (1-2 of 12 runs), before and after. The rewrite did not clearly help; the difference of one run is within noise at 2 runs per query. No false triggers either way.
- A plausible reason, from the skill's own notes: Claude only consults a skill for tasks it cannot handle easily, and "add a channel" in a repo with a `CLAUDE.md` and existing adapters looks doable without one. I did not test that explanation.
- What it changes for us: do not rely on auto-discovery. `CLAUDE.md` now points agents at the three project skills (done in this change, effect not measured). The orchestrator's dev node should also name the skill in its task prompt: not done.
- Not done: the skill's automatic loop (`run_loop.py`, train/test split, up to 5 iterations), evals for `add-integration` and `ship-check`, more runs per query.
