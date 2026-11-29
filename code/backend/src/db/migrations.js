import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultMigrationsDir = path.resolve(__dirname, '../../migrations');

/**
 * Returns sorted migration filenames from /migrations that have not yet been
 * recorded in the schema_migrations table.
 */
export async function getPendingMigrations(clientPool = pool, migrationsDir = defaultMigrationsDir) {
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    return [];
  }

  let appliedRows = [];
  try {
    const result = await clientPool.query('SELECT version FROM schema_migrations');
    appliedRows = result.rows;
  } catch (err) {
    // 42P01 = undefined_table: schema_migrations does not exist yet, so all migrations are pending
    if (err.code === '42P01') {
      return files;
    }
    throw err;
  }

  const appliedSet = new Set(appliedRows.map((r) => r.version));
  return files.filter((f) => !appliedSet.has(f));
}
