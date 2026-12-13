export interface ServerEnvironment {
  DATABASE_URL?: string;
}

export interface ServerDatabaseConfig {
  connectionString: string;
}

export function getServerDatabaseConfig(
  environment: ServerEnvironment,
): ServerDatabaseConfig {
  if (typeof window !== "undefined") {
    throw new Error("Server database configuration is not available in the browser.");
  }

  const connectionString = environment.DATABASE_URL?.trim();

  if (!connectionString) {
    throw new Error("DATABASE_URL must be configured on the server.");
  }

  const url = new URL(connectionString);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use a PostgreSQL connection URL.");
  }

  return { connectionString };
}
