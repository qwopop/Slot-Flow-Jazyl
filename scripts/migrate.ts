import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

/** Apply db/migrations/*.sql in order, once each. Usage: npm run db:migrate [-- --url postgres://...] */
async function main() {
  const urlArg = process.argv.indexOf("--url");
  const url = urlArg > 0 ? process.argv[urlArg + 1] : process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/slotflow";
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
    const done = new Set((await sql`SELECT name FROM schema_migrations`).map((r) => r.name));
    const dir = join(process.cwd(), "db", "migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const text = readFileSync(join(dir, f), "utf8").replace(/CREATE TABLE schema_migrations[\s\S]*?\);\s*$/m, "");
      await sql.begin(async (tx) => {
        // nosemgrep: slotflow-sql-unsafe -- migration files are trusted repository content, not user input
        await tx.unsafe(text);
        await tx`INSERT INTO schema_migrations (name) VALUES (${f})`;
      });
      console.log(`applied ${f}`);
    }
    console.log("migrations up to date");
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
