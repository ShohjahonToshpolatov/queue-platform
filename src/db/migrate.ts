import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { pool } from './pool';

/**
 * Runs pending SQL files from src/db/migrations in lexical order inside transactions.
 */
export async function runMigrations(dbPool: Pool = pool): Promise<string[]> {
  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const client = await dbPool.connect();
  const applied: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existingResult = await client.query<{ filename: string }>(
      'SELECT filename FROM schema_migrations'
    );
    const existing = new Set(existingResult.rows.map((row) => row.filename));

    for (const file of files) {
      if (existing.has(file)) {
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    client.release();
  }

  return applied;
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `Applied migrations: ${applied.join(', ')}`
          : 'Database schema is up to date.'
      );
      return pool.end();
    })
    .catch((error) => {
      console.error('Migration failed:', error);
      process.exitCode = 1;
      return pool.end();
    });
}
