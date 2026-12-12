import postgres from "postgres";
import { env } from "./env";
import { traceQuery } from "./telemetry";

type Sql = ReturnType<typeof postgres>;

const g = globalThis as unknown as { __slotflowSql?: Sql };

type Env = Record<string, string | undefined>;

function int(e: Env, name: string, def: number): number {
  const n = Number(e[name]);
  return e[name] !== undefined && e[name] !== "" && Number.isFinite(n) && n >= 0 ? n : def;
}

/**
 * Pool settings from the environment (see docs/adr/0007-pgbouncer-transaction-pooling.md).
 * Behind PgBouncer in transaction mode set DB_PREPARE=false: a prepared statement lives on one server connection,
 * but consecutive transactions of one client may run on different server connections.
 */
export function poolOptions(e: Env = process.env) {
  const maxLifetime = int(e, "DB_MAX_LIFETIME_SECONDS", 0);
  return {
    max: Math.max(1, int(e, "DB_POOL_MAX", 10)),
    idle_timeout: int(e, "DB_IDLE_TIMEOUT_SECONDS", 300),
    connect_timeout: int(e, "DB_CONNECT_TIMEOUT_SECONDS", 10),
    // 0 keeps the driver default (a random 30-60 min, so connections do not all recycle at once).
    ...(maxLifetime > 0 ? { max_lifetime: maxLifetime } : {}),
    prepare: !["false", "0", "off"].includes((e.DB_PREPARE || "").toLowerCase()),
    connection: { application_name: e.DB_APPLICATION_NAME || "slotflow" },
  };
}

/** Shared connection pool (survives Next.js dev hot reloads). */
function getSql(): Sql {
  if (!g.__slotflowSql) {
    g.__slotflowSql = postgres(env.databaseUrl, {
      ...poolOptions(),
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

