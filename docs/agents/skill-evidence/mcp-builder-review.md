# `mcp-builder` skill: review of SlotFlow's MCP server

Skill: https://github.com/anthropics/skills/tree/main/skills/mcp-builder (Apache-2.0, commit `c82f95b`), installed in `.agents/skills/mcp-builder/` (SKILL.md and `reference/mcp_best_practices.md`; the other reference files cover languages we do not use). Issue: #104. Target: `src/server/mcp.ts`, 11 tools.

The skill's best-practices reference was read in full and each tool was checked against it.

| Best practice | Before | After |
|---|---|---|
| Every tool has a human `title` | none | all 11 |
| Annotations: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` | partial; `update_lead_status` had none | all four on every tool |
| Destructive tools say so | `update_prompt` (overwrites the whole prompt) was `destructiveHint: false` | `true` |
| Pagination for list tools: `total`, `has_more`, `next_offset` | bare arrays cut at 50 / 100; a client could not tell it saw everything | `{total, count, offset, has_more, next_offset, items}`, `limit` 1-100, `offset` |
| Actionable errors | already: `HttpError` codes with messages | unchanged |
| Tool names with a service prefix (`slotflow_...`) | no prefix | **not changed**: existing connectors use the current names; documented deviation |
| `outputSchema` / structured output | text plus `structuredContent` | not added (out of scope) |

Tests (written first, seen failing): `tests/mcp-api.test.ts` "MCP tool metadata and paging". Full suite 347/347.

**Breaking change:** the three list tools now return an object instead of an array (in `CHANGELOG.md`). Not checked against any external MCP client; anyone who parsed the old array needs to read `items`.
