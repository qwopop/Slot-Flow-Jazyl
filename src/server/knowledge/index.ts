import { sql } from "../db";
import { env } from "../env";
import { log } from "../logger";
import { getProvider } from "../llm";
import { chunkText } from "./chunk";
import { extractFromUrl } from "./extract";

const MAX_CHUNKS_PER_DOC = 400;

function vec(v: number[]) {
  return `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(6) : "0")).join(",")}]`;
}

/** Extract (for URLs), chunk, embed and store a knowledge document. */
export async function indexDocument(documentId: string) {
  const [doc] = await sql`SELECT * FROM knowledge_documents WHERE id = ${documentId}`;
  if (!doc) return;
  await sql`UPDATE knowledge_documents SET status = 'indexing', error = NULL WHERE id = ${documentId}`;
  try {
    let text: string = doc.raw_text || "";
    if (doc.kind === "url" && !text) {
      const r = await extractFromUrl(doc.source);
      text = r.text;
      await sql`UPDATE knowledge_documents SET raw_text = ${text}, title = ${r.title || doc.title} WHERE id = ${documentId}`;
    }
    const chunks = chunkText(text).slice(0, MAX_CHUNKS_PER_DOC);
    if (!chunks.length) throw new Error("empty_document");
    const embeddings = await getProvider().embed(chunks);
    await sql.begin(async (tx) => {
      await tx`DELETE FROM knowledge_chunks WHERE document_id = ${documentId}`;
      for (let i = 0; i < chunks.length; i++) {
        await tx`INSERT INTO knowledge_chunks (document_id, project_id, idx, content, embedding_model, embedding)
          VALUES (${documentId}, ${doc.project_id}, ${i}, ${chunks[i]}, ${env.embeddingModel}, ${vec(embeddings[i])}::vector)`;
      }
      await tx`UPDATE knowledge_documents SET status = 'ready', chunk_count = ${chunks.length} WHERE id = ${documentId}`;
    });
  } catch (e) {
    // The owner sees this text in the dashboard: never show any part of a platform API key.
    const msg = (e instanceof Error ? e.message : String(e)).replace(/\b(sk|gsk|AIza)[-_A-Za-z0-9*]{6,}/g, "[key hidden]");
    await sql`UPDATE knowledge_documents SET status = 'error', error = ${msg.slice(0, 500)} WHERE id = ${documentId}`;
  }
}

export interface RetrievedChunk {
  id: string;
  document_id: string;
  title: string;
  content: string;
  score: number;
}

/** Top-k cosine similarity search over the project's chunks. */
export async function searchKnowledge(projectId: string, query: string, k = 5, minScore = env.llmProvider === "mock" ? 0.05 : 0.25): Promise<RetrievedChunk[]> {
  if (!query.trim()) return [];
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM knowledge_chunks WHERE project_id = ${projectId}`;
  if (!n) return [];
  let e: number[];
  try {
    [e] = await getProvider().embed([query]);
  } catch (err) {
    // An unavailable embedding model must not stop the bot from answering; it just answers without the knowledge base.
    log.error("knowledge search skipped: embedding failed", { projectId, error: err instanceof Error ? err.message : String(err) });
    return [];
  }
  const rows = await sql`
    SELECT c.id, c.document_id, d.title, c.content, 1 - (c.embedding <=> ${vec(e)}::vector) AS score
    FROM knowledge_chunks c JOIN knowledge_documents d ON d.id = c.document_id
    WHERE c.project_id = ${projectId} AND c.embedding_model = ${env.embeddingModel}
    ORDER BY c.embedding <=> ${vec(e)}::vector
    LIMIT ${k}`;
  return rows.map((r) => ({ id: r.id, document_id: r.document_id, title: r.title, content: r.content, score: Number(r.score) })).filter((r) => r.score >= minScore);
}
