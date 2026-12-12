import { describe, expect, it } from "vitest";
import { poolOptions } from "@/server/db";

describe("connection pool options", () => {
  it("defaults suit a direct Postgres connection", () => {
    const o = poolOptions({});
    expect(o).toMatchObject({ max: 10, idle_timeout: 300, connect_timeout: 10, prepare: true, connection: { application_name: "slotflow" } });
    expect(o).not.toHaveProperty("max_lifetime");
  });

  it("can be tuned for PgBouncer transaction mode", () => {
    const o = poolOptions({ DB_POOL_MAX: "4", DB_PREPARE: "false", DB_IDLE_TIMEOUT_SECONDS: "30", DB_CONNECT_TIMEOUT_SECONDS: "5", DB_MAX_LIFETIME_SECONDS: "900", DB_APPLICATION_NAME: "slotflow-worker" });
    expect(o).toMatchObject({ max: 4, prepare: false, idle_timeout: 30, connect_timeout: 5, max_lifetime: 900, connection: { application_name: "slotflow-worker" } });
  });

  it("ignores invalid values instead of crashing at startup", () => {
    const o = poolOptions({ DB_POOL_MAX: "lots", DB_PREPARE: "OFF", DB_CONNECT_TIMEOUT_SECONDS: "-3" });
    expect(o.max).toBe(10);
    expect(o.prepare).toBe(false);
    expect(o.connect_timeout).toBe(10);
  });
});
