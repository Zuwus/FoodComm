import { Pool } from "pg";
import { getServerDatabaseConfig } from "../../src/lib/database/serverConfig.ts";

let pool: Pool | null = null;

export function getRestaurantDatabasePool(): Pool {
  if (pool) return pool;

  const { connectionString } = getServerDatabaseConfig(process.env);
  pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });
  pool.on("error", () => {
    console.error("[restaurants] Unexpected idle PostgreSQL client error.");
  });

  return pool;
}
