import pg from "pg";
const { Pool } = pg;
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function initializeDatabase() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const migration = fs.readFileSync(
      path.join(__dirname, "../migrations/001_initial_schema.sql"),
      "utf8"
    );

    await client.query(migration);

    await client.query("COMMIT");

    const result = await client.query(`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `);

    console.log("ReachBoost database initialized!");
    console.table(result.rows);

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

initializeDatabase().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
