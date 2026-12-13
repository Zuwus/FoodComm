import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import pg from "pg";

const { Client } = pg;
const migrationDirectory = fileURLToPath(
  new URL("../../database/migrations/", import.meta.url),
);
const migrationFilenamePattern = /^(\d{4})_([a-z0-9]+(?:_[a-z0-9]+)*)\.sql$/;
const checksumPattern = /^[a-f0-9]{64}$/;
const advisoryLockKeys = [1179798852, 1297302868];

const metadataSchema = `
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename TEXT PRIMARY KEY,
  checksum TEXT NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.schema_migration_attempts (
  attempt_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  filename TEXT NOT NULL,
  checksum TEXT NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  error_message TEXT,
  CONSTRAINT schema_migration_attempts_state_check CHECK (
    (status = 'running' AND finished_at IS NULL AND error_message IS NULL)
    OR (status = 'succeeded' AND finished_at IS NOT NULL AND error_message IS NULL)
    OR (status = 'failed' AND finished_at IS NOT NULL AND error_message IS NOT NULL)
  )
);
`;

const unmanagedPublicObjectsQuery = `
SELECT object_type, object_name
FROM (
  SELECT 'relation' AS object_type, class_obj.relname AS object_name
  FROM pg_catalog.pg_class AS class_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = class_obj.relnamespace
  WHERE namespace.nspname = 'public'
    AND class_obj.relkind IN ('r', 'p', 'v', 'm', 'S', 'f', 'c')
    AND class_obj.relname NOT IN (
      'schema_migrations',
      'schema_migration_attempts',
      'schema_migration_attempts_attempt_id_seq'
    )

  UNION ALL

  SELECT 'function', proc_obj.proname
  FROM pg_catalog.pg_proc AS proc_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = proc_obj.pronamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'type', type_obj.typname
  FROM pg_catalog.pg_type AS type_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = type_obj.typnamespace
  WHERE namespace.nspname = 'public'
    AND type_obj.typtype <> 'c'
    AND type_obj.typelem = 0

  UNION ALL

  SELECT 'collation', collation_obj.collname
  FROM pg_catalog.pg_collation AS collation_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = collation_obj.collnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'conversion', conversion_obj.conname
  FROM pg_catalog.pg_conversion AS conversion_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = conversion_obj.connamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'operator', operator_obj.oprname
  FROM pg_catalog.pg_operator AS operator_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = operator_obj.oprnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'operator class', opclass_obj.opcname
  FROM pg_catalog.pg_opclass AS opclass_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = opclass_obj.opcnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'operator family', opfamily_obj.opfname
  FROM pg_catalog.pg_opfamily AS opfamily_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = opfamily_obj.opfnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'text search configuration', ts_config.cfgname
  FROM pg_catalog.pg_ts_config AS ts_config
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = ts_config.cfgnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'text search dictionary', ts_dict.dictname
  FROM pg_catalog.pg_ts_dict AS ts_dict
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = ts_dict.dictnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'text search parser', ts_parser.prsname
  FROM pg_catalog.pg_ts_parser AS ts_parser
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = ts_parser.prsnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'text search template', ts_template.tmplname
  FROM pg_catalog.pg_ts_template AS ts_template
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = ts_template.tmplnamespace
  WHERE namespace.nspname = 'public'

  UNION ALL

  SELECT 'extended statistics', stats_obj.stxname
  FROM pg_catalog.pg_statistic_ext AS stats_obj
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = stats_obj.stxnamespace
  WHERE namespace.nspname = 'public'
) AS public_objects
ORDER BY object_type, object_name
`;

export function calculateChecksum(contents) {
  return createHash("sha256").update(contents).digest("hex");
}

export function orderMigrationFilenames(filenames) {
  const parsed = filenames.map((filename) => {
    const match = migrationFilenamePattern.exec(filename);
    if (!match) {
      throw new Error(
        `Invalid migration filename "${filename}"; expected NNNN_lowercase_name.sql.`,
      );
    }

    const sequence = Number(match[1]);
    if (sequence === 0) {
      throw new Error(`Migration sequence must be positive: "${filename}".`);
    }

    return { filename, sequence };
  });

  parsed.sort((first, second) => first.sequence - second.sequence);

  for (let index = 0; index < parsed.length; index += 1) {
    if (index > 0 && parsed[index - 1].sequence === parsed[index].sequence) {
      throw new Error(
        `Duplicate migration sequence ${String(parsed[index].sequence).padStart(4, "0")}.`,
      );
    }
    if (parsed[index].sequence !== index + 1) {
      throw new Error(
        `Migration sequence gap before "${parsed[index].filename}".`,
      );
    }
  }

  return parsed.map(({ filename }) => filename);
}

function firstSqlCommand(sql) {
  let index = sql.charCodeAt(0) === 0xfeff ? 1 : 0;

  while (index < sql.length) {
    while (/\s/.test(sql[index] ?? "")) index += 1;

    if (sql.startsWith("--", index)) {
      const newline = sql.indexOf("\n", index + 2);
      index = newline === -1 ? sql.length : newline + 1;
      continue;
    }

    if (sql.startsWith("/*", index)) {
      let depth = 1;
      index += 2;
      while (index < sql.length && depth > 0) {
        if (sql.startsWith("/*", index)) {
          depth += 1;
          index += 2;
        } else if (sql.startsWith("*/", index)) {
          depth -= 1;
          index += 2;
        } else {
          index += 1;
        }
      }
      if (depth !== 0) {
        throw new Error("Unterminated leading SQL block comment.");
      }
      continue;
    }

    break;
  }

  return /^[a-z]+/i.exec(sql.slice(index))?.[0].toUpperCase() ?? null;
}

function lastSqlTransactionCommand(sql) {
  const lines = sql.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (!line || line.startsWith("--")) continue;

    const match =
      /^(COMMIT|END|ROLLBACK)(?:\s+(?:WORK|TRANSACTION))?\s*;(?:\s*--.*)?$/i
        .exec(line);
    return match?.[1].toUpperCase() ?? null;
  }
  return null;
}

export function findTransactionWrapper(sql) {
  const firstCommand = firstSqlCommand(sql);
  if (firstCommand === "BEGIN" || firstCommand === "START") {
    return `leading ${firstCommand} transaction statement`;
  }

  const lastCommand = lastSqlTransactionCommand(sql);
  if (lastCommand) return `trailing ${lastCommand} transaction statement`;

  return null;
}

export async function readMigrationFiles(directory = migrationDirectory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const filenames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name);
  const orderedFilenames = orderMigrationFilenames(filenames);

  return Promise.all(
    orderedFilenames.map(async (filename) => {
      const contents = await readFile(path.join(directory, filename));
      return {
        filename,
        checksum: calculateChecksum(contents),
        sql: contents.toString("utf8"),
      };
    }),
  );
}

export function validateAppliedMigrations(migrations, appliedRows) {
  const migrationsByName = new Map(
    migrations.map((migration) => [migration.filename, migration]),
  );
  const appliedByName = new Map();

  for (const row of appliedRows) {
    if (!checksumPattern.test(row.checksum)) {
      throw new Error(`Invalid stored checksum for "${row.filename}".`);
    }
    if (!migrationsByName.has(row.filename)) {
      throw new Error(
        `Applied migration "${row.filename}" is missing from the migration directory.`,
      );
    }
    appliedByName.set(row.filename, row);
  }

  let foundPending = false;
  for (const migration of migrations) {
    const applied = appliedByName.get(migration.filename);
    if (!applied) {
      foundPending = true;
      continue;
    }
    if (foundPending) {
      throw new Error(
        `Migration ledger is out of order at "${migration.filename}".`,
      );
    }
    if (applied.checksum !== migration.checksum) {
      throw new Error(
        `Checksum mismatch for applied migration "${migration.filename}"; restore the historical file.`,
      );
    }
  }

  return appliedByName;
}

async function createMetadataTables(client) {
  await client.query("BEGIN");
  try {
    await client.query(metadataSchema);
    await client.query(
      "SELECT filename, checksum, applied_at FROM public.schema_migrations LIMIT 0",
    );
    await client.query(
      `SELECT attempt_id, filename, checksum, status, started_at,
              finished_at, error_message
       FROM public.schema_migration_attempts
       LIMIT 0`,
    );
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Metadata-table initialization and rollback both failed.",
      );
    }
    throw error;
  }
}

function safeErrorMessage(error, connectionString = "") {
  let message = error instanceof Error ? error.message : String(error);
  const secrets = new Set();
  const addSecret = (secret) => {
    if (!secret) return;
    secrets.add(secret);
    try {
      secrets.add(decodeURIComponent(secret));
    } catch {
      // Keep the original encoded credential even if it is not valid URI encoding.
    }
  };

  if (connectionString) {
    addSecret(connectionString);
    try {
      const connectionUrl = new URL(connectionString);
      addSecret(connectionUrl.username);
      addSecret(connectionUrl.password);
    } catch {
      // The exact connection string is still redacted above.
    }
  }

  for (const secret of secrets) {
    message = message.split(secret).join("[redacted]");
  }

  return message
    .replace(/(?:postgres|postgresql):\/\/[^\s"'<>]+/gi, "[redacted database URL]")
    .slice(0, 2000);
}

async function recordAttemptFailure(client, attemptId, errorMessage) {
  const result = await client.query(
    `UPDATE public.schema_migration_attempts
     SET status = 'failed', finished_at = NOW(), error_message = $2
     WHERE attempt_id = $1 AND status = 'running'`,
    [attemptId, errorMessage],
  );

  if (result.rowCount !== 1) {
    throw new Error(
      `Could not persist failure state for migration attempt ${attemptId}.`,
    );
  }
}

export async function applyMigration(client, migration, connectionString = "") {
  const attempt = await client.query(
    `INSERT INTO public.schema_migration_attempts
       (filename, checksum, status)
     VALUES ($1, $2, 'running')
     RETURNING attempt_id`,
    [migration.filename, migration.checksum],
  );
  const attemptId = attempt.rows[0]?.attempt_id;
  if (attemptId === undefined) {
    throw new Error(`Could not create an attempt record for "${migration.filename}".`);
  }

  let transactionStarted = false;
  try {
    const wrapper = findTransactionWrapper(migration.sql);
    if (wrapper) {
      throw new Error(
        `Migration "${migration.filename}" has an ${wrapper}; ` +
          "the runner owns transaction boundaries. Do not strip or rewrite applied migrations.",
      );
    }

    await client.query("BEGIN");
    transactionStarted = true;
    await client.query(migration.sql);
    await client.query(
      `INSERT INTO public.schema_migrations (filename, checksum)
       VALUES ($1, $2)`,
      [migration.filename, migration.checksum],
    );
    const success = await client.query(
      `UPDATE public.schema_migration_attempts
       SET status = 'succeeded', finished_at = NOW()
       WHERE attempt_id = $1 AND status = 'running'`,
      [attemptId],
    );
    if (success.rowCount !== 1) {
      throw new Error(`Attempt ${attemptId} is no longer marked running.`);
    }
    await client.query("COMMIT");
    transactionStarted = false;
  } catch (error) {
    let failure = error;
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        failure = new AggregateError(
          [error, rollbackError],
          `Migration "${migration.filename}" failed and rollback could not be confirmed.`,
        );
      }
    }

    try {
      await recordAttemptFailure(
        client,
        attemptId,
        safeErrorMessage(failure, connectionString),
      );
    } catch (recordError) {
      throw new AggregateError(
        [failure, recordError],
        `Migration "${migration.filename}" failed and its attempt could not be marked failed.`,
      );
    }

    throw failure;
  }
}

async function assertNoUnresolvedAttempts(client) {
  const result = await client.query(
    `SELECT attempt_id, filename, started_at
     FROM public.schema_migration_attempts
     WHERE status = 'running'
     ORDER BY started_at`,
  );

  if (result.rows.length > 0) {
    const filenames = result.rows.map((row) => row.filename).join(", ");
    throw new Error(
      `Unresolved running migration attempts exist (${filenames}); inspect and resolve them before continuing.`,
    );
  }
}

async function assertNoUntrackedSchema(client) {
  const result = await client.query(unmanagedPublicObjectsQuery);
  if (result.rows.length > 0) {
    throw new Error(
      `The public schema contains ${result.rows.length} user-created objects without migration history; inspect it manually before running migrations.`,
    );
  }
}

export async function runMigrations(
  client,
  directory = migrationDirectory,
  connectionString = "",
) {
  const migrations = await readMigrationFiles(directory);
  const lock = await client.query(
    "SELECT pg_try_advisory_lock($1, $2) AS locked",
    advisoryLockKeys,
  );
  if (!lock.rows[0]?.locked) {
    throw new Error("Another migration runner currently holds the advisory lock.");
  }

  let migrationError;
  try {
    const ledgerExists = await client.query(
      "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS ledger_exists",
    );
    const appliedResult = ledgerExists.rows[0]?.ledger_exists
      ? await client.query(
          `SELECT filename, checksum
           FROM public.schema_migrations
           ORDER BY filename`,
        )
      : { rows: [] };
    if (appliedResult.rows.length === 0) {
      await assertNoUntrackedSchema(client);
    }

    await createMetadataTables(client);
    const applied = validateAppliedMigrations(
      migrations,
      appliedResult.rows,
    );
    await assertNoUnresolvedAttempts(client);

    const completed = [];
    for (const migration of migrations) {
      if (applied.has(migration.filename)) {
        completed.push({ filename: migration.filename, status: "skipped" });
        continue;
      }

      await applyMigration(client, migration, connectionString);
      completed.push({ filename: migration.filename, status: "applied" });
    }

    return completed;
  } catch (error) {
    migrationError = error;
    throw error;
  } finally {
    try {
      const unlocked = await client.query(
        "SELECT pg_advisory_unlock($1, $2) AS unlocked",
        advisoryLockKeys,
      );
      if (!unlocked.rows[0]?.unlocked) {
        throw new Error("The migration advisory lock was not released.");
      }
    } catch (unlockError) {
      if (migrationError) {
        throw new AggregateError(
          [migrationError, unlockError],
          "Migration execution and advisory lock release both failed.",
        );
      }
      throw unlockError;
    }
  }
}

export async function runMigrationsWithClient(
  client,
  connectionString,
  directory = migrationDirectory,
) {
  let connected = false;
  let migrationError;
  try {
    await client.connect();
    connected = true;
    return await runMigrations(client, directory, connectionString);
  } catch (error) {
    migrationError = error;
    throw error;
  } finally {
    if (connected) {
      try {
        await client.end();
      } catch (closeError) {
        if (migrationError) {
          throw new AggregateError(
            [migrationError, closeError],
            "Migration execution and database connection cleanup both failed.",
          );
        }
        throw closeError;
      }
    }
  }
}

function getDatabaseUrl(environment = process.env) {
  const connectionString = environment.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("Set DATABASE_URL in the server environment to run migrations.");
  }

  let connectionUrl;
  try {
    connectionUrl = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  if (
    connectionUrl.protocol !== "postgres:" &&
    connectionUrl.protocol !== "postgresql:"
  ) {
    throw new Error("DATABASE_URL must use the postgres or postgresql protocol.");
  }

  return connectionString;
}

async function main() {
  const connectionString = getDatabaseUrl();
  const client = new Client({
    connectionString,
    application_name: "foodcomm-migration-runner",
    connectionTimeoutMillis: 10_000,
  });
  const results = await runMigrationsWithClient(client, connectionString);
  for (const result of results) {
    console.log(`${result.status}: ${result.filename}`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(`Migration runner failed: ${safeErrorMessage(error, process.env.DATABASE_URL ?? "")}`);
    process.exitCode = 1;
  });
}
