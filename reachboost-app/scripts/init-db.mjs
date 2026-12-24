import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000
});

async function migrate() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(824610)"
    );

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    const directory = path.join(__dirname, "../migrations");

    const files = fs.readdirSync(directory)
      .filter(file => file.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const result = await client.query(
        "SELECT filename FROM schema_migrations WHERE filename=$1",
        [file]
      );

      if (result.rowCount) {
        console.log("Already applied:", file);
        continue;
      }

      const sql = fs.readFileSync(
        path.join(directory, file), "utf8"
      );

      await client.query(sql);

      await client.query(
        "INSERT INTO schema_migrations(filename) VALUES($1)",
        [file]
      );

      console.log("Applied:", file);
    }

    await client.query("COMMIT");
    console.log("Database migrations completed.");

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

try {
  await migrate();
} catch {
  console.error("Migration failed. Check database connectivity and schema.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
