# ADR 0003: Several LLM providers with automatic fallback and an offline mock

- Status: accepted (recorded retroactively on 2026-12-10)
- Issue: #22

## Context
The product is free for owners, so model cost matters, and the cheapest or free models are rate-limited or go down. Tests and local development must not depend on a paid key or the network.

## Decision
`src/server/llm/` speaks the OpenAI-compatible protocol to OpenAI, Gemini, OpenRouter and Groq. `chatWithFallback` walks a model chain (the project's model first, then a fixed fallback order); a failing model goes on a cooldown. Models are only offered if their provider has a key. With no key, a deterministic offline provider (`mock.ts`) answers from the price list, FAQ and knowledge, which is also what CI uses.

## Alternatives considered
- **One provider:** one outage or rate limit stops every bot.
- **A gateway service (LiteLLM etc.):** another component to run; the four providers share one protocol, so the in-process chain is small.

## Consequences
- Resilient and cheap; tests are deterministic.
- The mock is **not** a quality benchmark. `docs/agents/EVALS.md` separates what the offline evals prove (wiring, grounding checks) from what only a live run can prove (model quality).
- Model ids and prices live in `models.ts` and must be kept current by hand.
