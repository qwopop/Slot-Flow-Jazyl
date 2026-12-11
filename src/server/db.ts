import postgres from "postgres";
import { env } from "./env";
import { traceQuery } from "./telemetry";

type Sql = ReturnType<typeof postgres>;

const g = globalThis as unknown as { __slotflowSql?: Sql };

/** Shared connection pool (survives Next.js dev hot reloads). */
function getSql(): Sql {
  if (!g.__slotflowSql) {
    g.__slotflowSql = postgres(env.databaseUrl, {
      max: Number(process.env.DB_POOL_MAX || 10),
      idle_timeout: 300,
      transform: { undefined: null },
      onnotice: () => {},
    });
  }
  return g.__slotflowSql;
}

export const sql: Sql = new Proxy((() => {}) as unknown as Sql, {
  apply(_t, _this, args) {
    return traceQuery((getSql() as unknown as (...a: unknown[]) => unknown)(...args), args[0]);
  },
  get(_t, prop) {
    const s = getSql() as unknown as Record<string | symbol, unknown>;
    const v = s[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(s) : v;
  },
});

export async function closeSql() {
  if (g.__slotflowSql) {
    await g.__slotflowSql.end({ timeout: 5 });
    g.__slotflowSql = undefined;
  }
}

