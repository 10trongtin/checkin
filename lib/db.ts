import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@/db/schema";
import "dotenv/config";

const { Pool } = pg;

declare global {
  // eslint-disable-next-line no-var
  var __globalPgPool: pg.Pool | undefined;
}

export function getPool(): pg.Pool {
  if (!global.__globalPgPool) {
    const connectionString =
      process.env.DATABASE_URL_TRANSACTION || process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is missing");
    }
    const pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 20,
      idleTimeoutMillis: 30000,
    });
    pool.on("error", (err) => {
      // Prevent unhandled error crashes when idle pooler connections are terminated by server
      console.warn("[pg-pool] Idle client error:", err.message);
    });
    global.__globalPgPool = pool;
  }
  return global.__globalPgPool;
}

/**
 * Base database client (system/seed/admin operations).
 */
export type AppDatabase = NodePgDatabase<typeof schema>;

let _dbInstance: AppDatabase | undefined;

function getDbInstance(): AppDatabase {
  if (!_dbInstance) {
    _dbInstance = drizzle(getPool(), { schema });
  }
  return _dbInstance;
}

/**
 * Base database client (system/seed/admin operations).
 * Lazily initialized on first property access so `next build` can collect
 * route metadata without requiring DATABASE_URL at build time.
 */
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const instance = getDbInstance();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

/**
 * Defense-in-depth tenant execution (§9.2, §12.6, §17.3):
 * 1. Switches to `checkin_app` role inside transaction (NOBYPASSRLS).
 * 2. Sets `app.current_tenant_id` session config for Postgres RLS policies.
 * 3. Any query must still explicitly filter `tenantId` in application code.
 */
export async function withTenantContext<T>(
  tenantId: string,
  callback: (tx: AppDatabase) => Promise<T>
): Promise<T> {
  if (!tenantId) {
    throw new Error("Tenant ID is required for withTenantContext");
  }

  const pool = getPool();
  const client = await pool.connect();
  const clientErrorHandler = (err: Error) => {
    console.warn("[pg-client] Acquired client error:", err.message);
  };
  client.on("error", clientErrorHandler);

  try {
    // Combine BEGIN + SET LOCAL ROLE in one round-trip, then bind tenant RLS context safely
    await client.query("BEGIN; SET LOCAL ROLE checkin_app;");
    await client.query(
      "SELECT set_config('app.current_tenant_id', $1, true)",
      [tenantId]
    );

    const txDb = drizzle(client, { schema });
    const result = await callback(txDb);

    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // rollback failure ignored if connection already broken
    }
    throw error;
  } finally {
    // Reset local role before releasing back to pool
    try {
      await client.query("RESET ROLE");
    } catch {
      // ignore
    }
    client.removeListener("error", clientErrorHandler);
    client.release();
  }
}
