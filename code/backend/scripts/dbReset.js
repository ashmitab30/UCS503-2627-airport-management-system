import 'dotenv/config';
import pg from 'pg';
import path from 'path';
import { pathToFileURL } from 'url';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

const { Client } = pg;

const DB_NAME_PATTERN = /^[A-Za-z0-9_]{1,63}$/;

export function validateDbName(dbName) {
  if (typeof dbName !== 'string' || !DB_NAME_PATTERN.test(dbName)) {
    throw new Error(
      `Invalid database name "${dbName ?? ''}". Only letters, digits, and underscores (1-63 chars) are allowed.`
    );
  }
  return dbName;
}

export function quoteIdentifier(identifier) {
  validateDbName(identifier);
  return `"${identifier.replace(/"/g, '""')}"`;
}

export function validateResetConfig({
  nodeEnv = process.env.NODE_ENV,
  argv = process.argv.slice(2),
  databaseUrl = process.env.DATABASE_URL,
} = {}) {
  if (nodeEnv === 'production') {
    throw new Error('Refusing to run db:reset when NODE_ENV=production.');
  }

  if (!argv.includes('--yes')) {
    throw new Error('Refusing to reset database without confirmation. Re-run with: npm run db:reset -- --yes');
  }

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set.');
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL.');
  }

  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName) {
    throw new Error('DATABASE_URL does not specify a database name.');
  }

  validateDbName(dbName);

  if (dbName.endsWith('_test')) {
    throw new Error(`Refusing to run db:reset on test database "${dbName}" (ends with "_test").`);
  }

  const host = parsed.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`Refusing to run db:reset on non-local host "${host}". Only localhost or 127.0.0.1 is allowed.`);
  }

  return {
    parsed,
    dbName,
    quotedDb: quoteIdentifier(dbName),
  };
}

function abort(message) {
  console.error(`FATAL: ${message}`);
  process.exit(1);
}

async function main() {
  let config;
  try {
    config = validateResetConfig();
  } catch (err) {
    abort(err.message);
  }

  const { parsed, dbName, quotedDb } = config;

  // Connect to the postgres maintenance database because PostgreSQL cannot drop a database we are connected to.
  const maintUrl = new URL(parsed.toString());
  maintUrl.pathname = '/postgres';

  const maintClient = new Client({ connectionString: maintUrl.toString() });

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

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  main().catch((err) => {
    console.error('db:reset failed:', err.message);
    process.exit(1);
  });
}
