/**
 * Renders docs/specs/DATA_MODEL.md from the live database schema (tables, columns, constraints, indexes).
 * A table without an entry in PURPOSES makes the generator fail, so new tables cannot go undocumented.
 * `npm run docs:data-model` writes the file; `npm run docs:data-model -- --check` and tests/data-model.test.ts verify it is current.
 */
type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, unknown>[]>;

const PURPOSES: Record<string, string> = {
  funnel_events: "Anonymous acquisition funnel: landing view, pricing click, bot created, channel connected, first customer reply, active on day 1 / 3 / 7. A random browser id and a project id only; no foreign key, so deleting an inactive bot keeps the history.",
  pilot_requests: "\"Join the pilot\" requests from the fake-door pricing section: the plan, the contact the visitor typed and the UTM source. Nobody is charged.",
  projects: "One business = one bot. Settings, instruction, working hours, booking / follow-up / handoff config, model, quota flags. No user accounts: access is a secret admin token of which only the SHA-256 hash is stored.",
  channels: "A connected way for customers to reach a bot: Telegram, website chat, email, WhatsApp (Cloud API or QR), Instagram, Messenger, plus the dashboard test chat. Credentials are stored encrypted (AES-256-GCM).",
  customers: "A person who writes to a bot, identified by the channel's external id (chat id, email address, session id).",
  conversations: "One thread per (project, customer). Holds AI / human mode, flags (needs human, has lead, booked, test) and a per-conversation reply lock so two workers never answer twice.",
  messages: "Every inbound and outbound message with its type, language, token usage, cost and the 'why this answer' trace.",
  leads: "A sales lead captured from a conversation (name, phone, request, custom fields) with a status: new, in progress, won, lost.",
  bookings: "Appointments made through the bot. No payments: bookings are logged and the owner is notified.",
  price_items: "The owner's price list the bot quotes from.",
  faq_items: "The owner's question / answer pairs the bot may use.",
  knowledge_documents: "Files, links and pasted texts added to the knowledge base, with indexing status.",
  knowledge_chunks: "Text fragments of knowledge documents with their pgvector embedding (1536 dimensions) for similarity search.",
  followup_jobs: "Scheduled reminders for customers who went silent (step, hint, run time, status).",
  oauth_clients: "MCP connector clients (ChatGPT, Claude) that registered themselves through OAuth dynamic registration: a name, redirect URIs and, for confidential clients, the SHA-256 hash of a secret (#357).",
  oauth_codes: "One-time OAuth authorization codes (10 minutes, PKCE S256), stored as hashes; issued when an owner approves a connector for one bot.",
  oauth_tokens: "Live OAuth grants of the MCP connector: hashes of the access token (1 hour, opens only /api/mcp) and refresh token (30 days, rotated on use). Deleted when the bot's admin token is rotated.",
  notifications: "Alerts to the owner (new lead, booking, handoff...) and whether they were delivered.",
  notification_destinations: "Telegram chats that receive the owner's alerts.",
  webhooks: "Outgoing webhooks of the owner's own systems (events, secret for signing).",
  custom_tools: "Owner-defined HTTP tools the bot may call during a conversation.",
  unanswered_questions: "Questions the bot could not answer from its facts ('what is the bot missing').",
  usage_counters: "Per project and local day: AI replies, tokens and cost; drives the daily free quota.",
  jobs: "Postgres-backed job queue (claimed with FOR UPDATE SKIP LOCKED): replies, follow-ups, indexing, notifications, webhooks, WhatsApp sends, CRM / Sheets syncs.",
  rate_limits: "Fixed-window rate limit counters shared by all instances.",
  heartbeats: "Liveness beats of background processes (the worker); read by /api/health.",
  audit_log: "Security-relevant actions per project (who, what, hashed IP).",
  pending_confirmations: "One-time codes confirming write actions requested through the AI-assistant (MCP) connector.",
  wa_auth: "Encrypted WhatsApp (QR) linked-device credentials and Signal keys, per channel.",
  google_sheets: "Google Sheets integration per project: Apps Script URL and shared secret (both encrypted), state and last sync.",
  amocrm: "amoCRM integration per project: account address, encrypted token, pipeline and stage mapping.",
  amocrm_links: "Maps a lead / customer to its amoCRM deal and contact ids (so edits update instead of duplicate).",
  bitrix24: "Bitrix24 integration per project: inbound webhook (encrypted), lead or deal mode and mapping.",
  airtable: "Airtable integration per project: personal access token (encrypted), base and table of the owner.",
  airtable_links: "Maps a lead to its Airtable record id.",
  bitrix24_links: "Maps a lead / customer to its Bitrix24 lead / deal / contact ids.",
  schema_migrations: "Names of the SQL migrations already applied (forward-only).",
};

const INVARIANTS = `
## Invariants

These hold for every row and are enforced by the schema (constraints below) or by the code paths named here.

1. **Tenant isolation.** Every business row carries \`project_id\`; every owner query filters by the project resolved from the admin token. Deleting a project cascades to all its data.
2. **No credentials in clear text.** Bot tokens, mailbox passwords, amoCRM tokens, Bitrix24 webhooks, the Google Sheets script URL and secret, WhatsApp auth and the owner's own AI key are stored with AES-256-GCM (\`src/server/crypto.ts\`); the admin token and IPs are stored only as hashes.
3. **One answer per customer message.** \`conversations.reply_lock_until\` is taken before a reply is generated; \`last_answered_in_at\` marks the newest customer message already answered; the job queue deduplicates by \`idempotency_key\`.
4. **Quota is reserved before the model is called** (\`usage_counters.ai_replies\`, atomic upsert) and refunded when generation fails.
5. **Bookings are only created for free slots.** \`createBooking\` in \`src/server/engine/booking.ts\` takes a per-project advisory lock, re-computes the free slots and refuses \`slot_not_available\`, so simultaneous requests cannot both win; cancelled bookings free the slot. This is enforced in code, not by a table constraint, so any new code that inserts into \`bookings\` must go through \`createBooking\`.
6. **A channel identity belongs to one bot** (unique external ids per channel type), so one Telegram token / mailbox / WhatsApp number cannot be attached to two projects.
7. **Migrations are forward-only**; \`schema_migrations\` records what ran.

`;

/** Makes text safe for a Markdown table cell: backslashes first (so `\|` in the input cannot undo the escape), then pipes, then newlines. */
export function escapeCell(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export async function renderDataModel(sql: Sql): Promise<string> {
  const esc = escapeCell;
  const cols = await sql`
    SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length
    FROM information_schema.columns WHERE table_schema = 'public' ORDER BY ordinal_position`;
  const cons0 = await sql`
    SELECT c.conrelid::regclass::text AS table_name, c.contype AS kind, c.conname AS name, pg_get_constraintdef(c.oid) AS def,
      (SELECT array_agg(a.attname ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)) AS columns
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public'`;
  const idx0 = await sql`
    SELECT tablename AS table_name, indexname AS name, indexdef AS def FROM pg_indexes
    WHERE schemaname = 'public' AND indexname NOT IN (SELECT conname FROM pg_constraint WHERE contype IN ('p', 'u'))`;

  // Sorted here, by code point, because the database's own collation differs between machines (this broke CI once).
  const cmp = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  const cons = [...cons0].sort((a, b) => cmp(a.table_name, b.table_name) || cmp(a.kind, b.kind) || cmp(a.name, b.name));
  const idx = [...idx0].sort((a, b) => cmp(a.table_name, b.table_name) || cmp(a.name, b.name));

  const tables = [...new Set(cols.map((c) => c.table_name as string))].sort(cmp);
  const missing = tables.filter((t) => !PURPOSES[t]);
  if (missing.length) throw new Error(`Add a one-line purpose to PURPOSES in scripts/lib/data-model.ts for: ${missing.join(", ")}`);
  const unknown = Object.keys(PURPOSES).filter((t) => !tables.includes(t));
  if (unknown.length) throw new Error(`PURPOSES describes tables that do not exist: ${unknown.join(", ")}`);

  const typeOf = (c: Record<string, unknown>) => {
    const t = String(c.data_type);
    if (t === "USER-DEFINED") return String(c.udt_name);
    if (t === "ARRAY") return String(c.udt_name).replace(/^_/, "") + "[]";
    if (t === "character varying") return `varchar(${c.character_maximum_length ?? ""})`;
    if (t === "timestamp with time zone") return "timestamptz";
    if (t === "integer") return "int";
    return t;
  };

  const out: string[] = [];
  out.push("# Data model\n");
  out.push("> Generated from the database schema by `npm run docs:data-model` (after `npm run db:migrate`). Do not edit by hand: `tests/data-model.test.ts` fails when this file is out of date. Purposes live in `scripts/lib/data-model.ts`.\n");
  out.push(`PostgreSQL 16 with the \`pgvector\` and \`pgcrypto\` extensions. ${tables.length} tables.\n`);
  // The schema's version is its latest migration (forward-only), so this line moves with every migration and cannot drift (#165).
  const [last] = await sql`SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1`;
  if (last) out.push(`Schema version: ${String(last.name).split("_")[0]} (latest migration \`${last.name}\`).\n`);

  // Relationship diagram from foreign keys.
  const fks = cons.filter((c) => c.kind === "f");
  out.push("## Relationships\n");
  out.push("```mermaid\nerDiagram");
  for (const f of fks) {
    const m = /REFERENCES (?:public\.)?"?([a-z_0-9]+)"?\(/.exec(String(f.def));
    if (!m) continue;
    out.push(`  ${m[1]} ||--o{ ${String(f.table_name).replace(/^public\./, "")} : "${(f.columns as string[]).join(",")}"`);
  }
  out.push("```\n");

  out.push(INVARIANTS.trim() + "\n");
  out.push("## Tables\n");
  out.push(tables.map((t) => `- [\`${t}\`](#${t})`).join("\n") + "\n");

  for (const t of tables) {
    out.push(`### ${t}\n`);
    out.push(PURPOSES[t] + "\n");
    const tc = cons.filter((c) => String(c.table_name).replace(/^public\./, "") === t);
    const notes = new Map<string, string[]>();
    const add = (col: string, n: string) => notes.set(col, [...(notes.get(col) ?? []), n]);
    for (const c of tc) {
      const list = (c.columns as string[] | null) ?? [];
      if (c.kind === "p") list.forEach((col) => add(col, "PK"));
      if (c.kind === "u") list.forEach((col) => add(col, list.length > 1 ? `UNIQUE(${list.join(", ")})` : "UNIQUE"));
      if (c.kind === "f") {
        const m = /REFERENCES (?:public\.)?"?([a-z_0-9]+)"?\(([^)]*)\)(.*)$/.exec(String(c.def));
        if (m) list.forEach((col) => add(col, `FK → ${m[1]}(${m[2]})${/ON DELETE CASCADE/.test(m[3]) ? " ON DELETE CASCADE" : /ON DELETE SET NULL/.test(m[3]) ? " ON DELETE SET NULL" : ""}`));
      }
    }
    out.push("| Column | Type | Null | Default | Notes |\n|---|---|---|---|---|");
    for (const c of cols.filter((x) => x.table_name === t)) {
      out.push(`| \`${c.column_name}\` | ${esc(typeOf(c))} | ${c.is_nullable === "YES" ? "yes" : "no"} | ${c.column_default ? "`" + esc(String(c.column_default)) + "`" : ""} | ${esc((notes.get(String(c.column_name)) ?? []).join("; "))} |`);
    }
    out.push("");
    const checks = tc.filter((c) => c.kind === "c");
    if (checks.length) {
      out.push("Checks:\n");
      for (const c of checks) out.push(`- \`${esc(String(c.def))}\``);
      out.push("");
    }
    const ix = idx.filter((i) => i.table_name === t);
    if (ix.length) {
      out.push("Indexes:\n");
      for (const i of ix) out.push(`- \`${esc(String(i.def).replace(/^CREATE (UNIQUE )?INDEX \S+ ON (public\.)?/, "$1INDEX ON "))}\``);
      out.push("");
    }
  }
  return out.join("\n") + "\n";
}
