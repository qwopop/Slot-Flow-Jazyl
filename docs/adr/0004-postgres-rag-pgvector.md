# ADR 0004: Knowledge-base search with pgvector in the main database

- Status: accepted (recorded retroactively on 2026-12-10)
- Issue: #22

## Context
Owners upload files and links; replies must be grounded in them. Collections are small per business (tens of documents), and every query is scoped to one business.

## Decision
Documents are chunked and embedded; vectors live in `knowledge_chunks` (pgvector) next to the rest of the data. A reply retrieves the top 5 chunks for its project. Embeddings come from the configured provider, with a deterministic hashed embedding offline.

## Alternatives considered
- **A hosted vector database:** an extra service and a second place where tenant data must be isolated and deleted.
- **Keyword search only:** misses paraphrases and other languages.

## Consequences
- Deleting a bot cascades to its vectors; backups cover everything at once.
- Query cost grows with total chunks; project-scoped filtering keeps it small, but index behaviour at very large tenant counts is untested until the load tests run.
