import 'dotenv/config';
import pg from 'pg';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

const { Client } = pg;

function abort(message) {
  console.error(`FATAL: ${message}`);
  process.exit(1);
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    abort('Refusing to run db:reset when NODE_ENV=production.');
  }

  if (!process.argv.slice(2).includes('--yes')) {
    abort('Refusing to reset database without confirmation. Re-run with: npm run db:reset -- --yes');
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    abort('DATABASE_URL is not set.');
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    abort('DATABASE_URL is not a valid URL.');
  }

  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName) {
    abort('DATABASE_URL does not specify a database name.');
  }

  if (dbName.endsWith('_test')) {
    abort(`Refusing to run db:reset on test database "${dbName}" (ends with "_test").`);
  }

  const host = parsed.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') {
    abort(`Refusing to run db:reset on non-local host "${host}". Only localhost or 127.0.0.1 is allowed.`);
  }

  // Connect to the postgres maintenance database because PostgreSQL cannot drop a database we are connected to.
  const maintUrl = new URL(parsed.toString());
  maintUrl.pathname = '/postgres';

  const maintClient = new Client({ connectionString: maintUrl.toString() });
  const quotedDb = `"${dbName.replace(/"/g, '""')}"`;

  try {
    await maintClient.connect();
    await maintClient.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      [dbName]
    );
    console.log(`Dropping database "${dbName}"...`);
    await maintClient.query(`DROP DATABASE IF EXISTS ${quotedDb}`);
    console.log(`Creating database "${dbName}"...`);
    await maintClient.query(`CREATE DATABASE ${quotedDb}`);
  } finally {
    await maintClient.end();
  }

  console.log('Running migrations...');
  await runMigrations();

  console.log('Running seed...');
  await runSeed({ endPool: true });

  console.log(`Database "${dbName}" reset complete.`);
}

main().catch((err) => {
  console.error('db:reset failed:', err.message);
  process.exit(1);
});
