import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  applyMigration,
  calculateChecksum,
  findTransactionWrapper,
  orderMigrationFilenames,
  readMigrationFiles,
  runMigrations,
  runMigrationsWithClient,
  validateAppliedMigrations,
} from "./migrate.mjs";

const migrationDirectory = fileURLToPath(
  new URL("../../database/migrations/", import.meta.url),
);

test("orders valid migration filenames numerically", () => {
  assert.deepEqual(
    orderMigrationFilenames([
      "0002_derived_restaurant_fields.sql",
      "0001_initial_schema.sql",
    ]),
    ["0001_initial_schema.sql", "0002_derived_restaurant_fields.sql"],
  );
});

test("rejects invalid, duplicate, and non-contiguous migration filenames", () => {
  assert.throws(
    () => orderMigrationFilenames(["initial_schema.sql"]),
    /Invalid migration filename/,
  );
  assert.throws(
    () =>
      orderMigrationFilenames([
        "0001_initial_schema.sql",
        "0001_second_schema.sql",
      ]),
    /Duplicate migration sequence/,
  );
  assert.throws(
    () =>
      orderMigrationFilenames([
        "0001_initial_schema.sql",
        "0003_third_schema.sql",
      ]),
    /Migration sequence gap/,
  );
});

test("calculates SHA-256 from the exact migration bytes", () => {
  assert.equal(
    calculateChecksum(Buffer.from("abc", "utf8")),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("accepts current migrations without outer transaction wrappers", async () => {
  const migrations = await readMigrationFiles(migrationDirectory);
  assert.equal(migrations.length, 2);
  for (const migration of migrations) {
    assert.equal(findTransactionWrapper(migration.sql), null, migration.filename);
  }
  assert.match(
    findTransactionWrapper("BEGIN;\nSELECT 1;\nCOMMIT;"),
    /leading BEGIN transaction statement/,
  );
  assert.equal(
    findTransactionWrapper("DO $$ BEGIN PERFORM 1; END $$;"),
    null,
  );
});

test("rejects missing history and checksum changes", () => {
  const migrations = [
    { filename: "0001_initial_schema.sql", checksum: "a".repeat(64) },
    { filename: "0002_derived_restaurant_fields.sql", checksum: "b".repeat(64) },
  ];

  assert.equal(
    validateAppliedMigrations(migrations, [
      { filename: migrations[0].filename, checksum: migrations[0].checksum },
    ]).size,
    1,
  );
  assert.throws(
    () =>
      validateAppliedMigrations(migrations, [
        { filename: migrations[0].filename, checksum: "c".repeat(64) },
      ]),
    /Checksum mismatch/,
  );
  assert.throws(
    () =>
      validateAppliedMigrations(migrations, [
        { filename: "0001_removed.sql", checksum: "a".repeat(64) },
      ]),
    /missing from the migration directory/,
  );
  assert.throws(
    () =>
      validateAppliedMigrations(migrations, [
        { filename: migrations[1].filename, checksum: migrations[1].checksum },
      ]),
    /out of order/,
  );
});

test("rolls back a failed migration and records failure after rollback", async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql.trim());
      if (sql.includes("INSERT INTO public.schema_migration_attempts")) {
        return { rows: [{ attempt_id: "1" }], rowCount: 1 };
      }
      if (sql === "CREATE TABLE deliberately_fails (") {
        throw new Error("synthetic migration failure");
      }
      return { rows: [], rowCount: 1 };
    },
  };

  await assert.rejects(
    applyMigration(client, {
      filename: "0001_test.sql",
      checksum: "a".repeat(64),
      sql: "CREATE TABLE deliberately_fails (",
    }),
    /synthetic migration failure/,
  );

  const rollbackIndex = calls.indexOf("ROLLBACK");
  const failedRecordIndex = calls.findIndex((sql) =>
    sql.includes("SET status = 'failed'"),
  );
  assert.notEqual(rollbackIndex, -1);
  assert.ok(failedRecordIndex > rollbackIndex);
  assert.equal(
    calls.some((sql) => sql.includes("INSERT INTO public.schema_migrations")),
    false,
  );
});

for (const scenario of [
  {
    name: "redacts a full PostgreSQL URL",
    errorMessage: (connectionString) =>
      `connection failed for ${connectionString}`,
  },
  {
    name: "redacts raw username and password fragments",
    errorMessage: () => "authentication failed for test-user with test/password",
  },
]) {
  test(`failed-attempt records ${scenario.name}`, async () => {
    const connectionString =
      "postgresql://test-user:test%2Fpassword@db.invalid/foodcomm";
    let recordedMessage;
    const client = {
      async query(sql, parameters = []) {
        if (sql.includes("INSERT INTO public.schema_migration_attempts")) {
          return { rows: [{ attempt_id: "4" }], rowCount: 1 };
        }
        if (sql === "CREATE TABLE deliberately_fails (") {
          throw new Error(scenario.errorMessage(connectionString));
        }
        if (sql.includes("SET status = 'failed'")) {
          recordedMessage = parameters[1];
        }
        return { rows: [], rowCount: 1 };
      },
    };

    await assert.rejects(
      applyMigration(
        client,
        {
          filename: "0001_test.sql",
          checksum: "f".repeat(64),
          sql: "CREATE TABLE deliberately_fails (",
        },
        connectionString,
      ),
    );

    assert.equal(typeof recordedMessage, "string");
    for (const secret of [
      connectionString,
      "test-user",
      "test%2Fpassword",
      "test/password",
    ]) {
      assert.equal(recordedMessage.includes(secret), false);
    }
  });
}

test("commits migration SQL and success ledger updates in one transaction", async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql.trim());
      if (sql.includes("INSERT INTO public.schema_migration_attempts")) {
        return { rows: [{ attempt_id: "2" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
  };

  await applyMigration(client, {
    filename: "0001_test.sql",
    checksum: "d".repeat(64),
    sql: "CREATE TABLE test_table (id integer);",
  });

  const beginIndex = calls.indexOf("BEGIN");
  const sqlIndex = calls.indexOf("CREATE TABLE test_table (id integer);");
  const ledgerIndex = calls.findIndex((sql) =>
    sql.includes("INSERT INTO public.schema_migrations"),
  );
  const successIndex = calls.findIndex((sql) =>
    sql.includes("SET status = 'succeeded'"),
  );
  const commitIndex = calls.indexOf("COMMIT");

  assert.ok(beginIndex < sqlIndex);
  assert.ok(sqlIndex < ledgerIndex);
  assert.ok(ledgerIndex < successIndex);
  assert.ok(successIndex < commitIndex);
});

test("rejects wrappers before starting a migration transaction", async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql.trim());
      if (sql.includes("INSERT INTO public.schema_migration_attempts")) {
        return { rows: [{ attempt_id: "3" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
  };

  await assert.rejects(
    applyMigration(client, {
      filename: "0001_test.sql",
      checksum: "e".repeat(64),
      sql: "BEGIN;\nCREATE TABLE test_table (id integer);\nCOMMIT;",
    }),
    /runner owns transaction boundaries/,
  );
  assert.equal(calls.includes("BEGIN"), false);
  assert.equal(
    calls.some((sql) => sql.includes("SET status = 'failed'")),
    true,
  );
});

test("refuses an unmanaged public schema before creating migration metadata", async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes("pg_try_advisory_lock")) {
        return { rows: [{ locked: true }] };
      }
      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ ledger_exists: false }] };
      }
      if (sql.includes("FROM pg_catalog.pg_class")) {
        return {
          rows: [
            { object_type: "relation", object_name: "existing_view" },
            { object_type: "function", object_name: "existing_function" },
          ],
        };
      }
      if (sql.includes("pg_advisory_unlock")) {
        return { rows: [{ unlocked: true }] };
      }
      return { rows: [], rowCount: 1 };
    },
  };

  await assert.rejects(
    runMigrations(client, migrationDirectory),
    /public schema contains 2 user-created objects/,
  );

  const inventoryQuery = calls.find((sql) =>
    sql.includes("FROM pg_catalog.pg_class"),
  );
  assert.match(inventoryQuery, /pg_catalog\.pg_proc/);
  assert.match(inventoryQuery, /pg_catalog\.pg_type/);
  assert.match(inventoryQuery, /schema_migration_attempts_attempt_id_seq/);
  assert.match(inventoryQuery, /namespace\.nspname = 'public'/);
  assert.equal(calls.includes("BEGIN"), false);
  assert.equal(calls.some((sql) => sql.includes("CREATE TABLE IF NOT EXISTS")), false);
  assert.equal(calls.some((sql) => sql.includes("pg_advisory_unlock")), true);
});

test("allows migrations to run against an empty public schema", async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes("pg_try_advisory_lock")) {
        return { rows: [{ locked: true }] };
      }
      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ ledger_exists: false }] };
      }
      if (sql.includes("FROM pg_catalog.pg_class")) {
        return { rows: [] };
      }
      if (sql.includes("INSERT INTO public.schema_migration_attempts")) {
        return { rows: [{ attempt_id: "5" }], rowCount: 1 };
      }
      if (sql.includes("pg_advisory_unlock")) {
        return { rows: [{ unlocked: true }] };
      }
      return { rows: [], rowCount: 1 };
    },
  };

  const results = await runMigrations(client, migrationDirectory);
  assert.deepEqual(results, [
    { filename: "0001_initial_schema.sql", status: "applied" },
    { filename: "0002_derived_restaurant_fields.sql", status: "applied" },
  ]);

  const inventoryIndex = calls.findIndex((sql) =>
    sql.includes("FROM pg_catalog.pg_class"),
  );
  const metadataTransactionIndex = calls.indexOf("BEGIN");
  assert.ok(inventoryIndex >= 0);
  assert.ok(metadataTransactionIndex > inventoryIndex);
  assert.equal(
    calls.some((sql) =>
      sql.includes("CREATE TABLE IF NOT EXISTS public.schema_migrations"),
    ),
    true,
  );
});

test("preserves migration errors and closes the client if unlocking fails", async () => {
  const unlockError = new Error("synthetic unlock failure");
  let connected = false;
  let ended = false;
  const client = {
    async connect() {
      connected = true;
    },
    async end() {
      ended = true;
    },
    async query(sql) {
      if (sql.includes("pg_try_advisory_lock")) {
        return { rows: [{ locked: true }] };
      }
      if (sql.includes("to_regclass('public.schema_migrations')")) {
        return { rows: [{ ledger_exists: false }] };
      }
      if (sql.includes("FROM pg_catalog.pg_class")) {
        return { rows: [{ object_type: "relation", object_name: "unmanaged" }] };
      }
      if (sql.includes("pg_advisory_unlock")) {
        throw unlockError;
      }
      return { rows: [], rowCount: 1 };
    },
  };

  await assert.rejects(
    runMigrationsWithClient(client, "postgresql://test-user:test-password@db.invalid/foodcomm", migrationDirectory),
    (error) => {
      assert.ok(error instanceof AggregateError);
      assert.match(error.errors[0].message, /public schema contains 1 user-created object/);
      assert.equal(error.errors[1], unlockError);
      return true;
    },
  );

  assert.equal(connected, true);
  assert.equal(ended, true);
});
