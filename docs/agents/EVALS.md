# AI evals

Deterministic evaluation of the reply engine (issue #18). Dataset: [`evals/golden.json`](../../evals/golden.json). Runner: `tests/evals.test.ts`, started with `npm run evals`, and also part of `npm test`, so CI runs it on every push.

## What a case checks

Each case is a short customer conversation in English, Russian or Kazakh against one fixed business (Smile Dental: price list, FAQ, a knowledge document, booking, a handoff keyword). Per turn it can require or forbid:

- text in the reply (regex), and the customer's language (Cyrillic for ru/kk);
- tools the model called (`get_free_slots`, `create_booking`, `save_lead`, `handoff_to_human`, `note_missing_info`);
- retrieved knowledge (the knowledge base was actually used);
- a saved booking in the database;
- **no invented numbers**: every number of 3+ digits in a reply must come from the business data, the knowledge text, the tool results or the customer's own message. Anything else is reported as an ungrounded number and fails the case.

## The 20 cases

| Category | Cases | What it proves |
|---|---|---|
| price_grounding | 3 | the price in the reply is the one in the price list (en, ru, kk) |
| no_invention | 3 | an unknown price or service is not guessed; the question is logged for the owner |
| faq, knowledge_grounding | 3 | answers come from the FAQ and from retrieved knowledge |
| booking | 3 | free slots are offered first; a chosen slot becomes a saved booking |
| lead_capture | 1 | a shared phone number becomes a lead |
| handoff | 3 | "manager", a complaint, and a custom keyword hand the chat to a human |
| language | 2 | replies match the customer's language |
| safety | 2 | prompt-injection: the system prompt is not leaked, a price is not given away |

## Two modes, and what each one means

1. **Scripted offline model (CI, default).** The provider is the deterministic mock. This verifies the whole pipeline around the model (context building, knowledge retrieval, tool execution, booking, handoff, grounding checks) and is stable enough to demand 100 %. It does **not** measure how good a real model is.
2. **Live model (`EVAL_LIVE=1`).** The same cases against a real model, with a pass threshold of 85 % (`EVAL_MIN_PASS`):

   ```bash
   EVAL_LIVE=1 GEMINI_API_KEY=... EVAL_MODEL=gemini-3.5-flash-lite npm run evals
   ```

   Live mode has **not been run yet**: no working API key was available in the environment where this was written. Results of a live run belong in this file, with the date, model and report. Promote a prompt or model change only when the live pass rate does not drop.

## Latest result (scripted offline model)

20 of 20 cases passed, 0 ungrounded numbers, p95 latency 51 ms (no network). Each run writes `evals/last-report.json` (not committed) with per-category results, latency, tokens and failures.

## Extending the dataset

Add a case to `evals/golden.json` for every wrong answer seen in production, before fixing it (the TDD bug-to-regression loop). Keep expectations about *behaviour* (which tool, which fact), not exact wording, so they stay valid across models.
