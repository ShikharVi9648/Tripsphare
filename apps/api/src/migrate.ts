async function main() {
  const dotenv = await import("dotenv");
  const { readFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  dotenv.config({ path: resolve(process.cwd(), "../../.env") });
  const { pool } = await import("./db.js");
  if (!pool) throw new Error("DATABASE_URL is required to run migrations.");
  const sql = await readFile(resolve(process.cwd(), "../../infra/db/migrations/001_initial.sql"), "utf8");
  const seedSql = process.env.SEED_DEMO_DATA === "true"
    ? await readFile(resolve(process.cwd(), "../../infra/db/seed/demo.sql"), "utf8")
    : undefined;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('tripsphere:migrations'))");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const applied = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", ["001_initial.sql"]);
    if (applied.rowCount) {
      console.log("Migration 001_initial.sql already applied");
    } else {
      const legacySchema = await client.query("SELECT to_regclass('public.users') AS users_table");
      if (legacySchema.rows[0]?.users_table) {
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", ["001_initial.sql"]);
        console.log("Recorded existing schema as migration 001_initial.sql");
      } else {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", ["001_initial.sql"]);
        console.log("Applied migration 001_initial.sql");
      }
    }
    if (seedSql) {
      await client.query(seedSql);
      console.log("Applied repeatable synthetic demo data");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool!.end();
  }
}
void main();
