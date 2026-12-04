import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

export function getDatabaseNameFromUrl(urlString) {
  if (!urlString) return null;
  try {
    const parsed = new URL(urlString);
    const name = parsed.pathname.replace(/^\//, '');
    return name || null;
  } catch {
    const match = String(urlString).match(/\/([^/?#]+)(?:\?.*)?$/);
    return match ? match[1] : null;
  }
}

export function assertTestDatabaseSafe(testDbName, devDbName) {
  if (!testDbName) {
    throw new Error('Test database safety check failed: No test database name specified.');
  }
  if (devDbName && testDbName === devDbName) {
    throw new Error(
      `Test database safety check failed: Test database name "${testDbName}" matches development database name "${devDbName}". Refusing to run tests against development database.`
    );
  }
  if (!testDbName.endsWith('_test')) {
    throw new Error(
      `Test database safety check failed: Test database name "${testDbName}" does not end with "_test". Refusing to run tests against non-test database.`
    );
  }
}

export function isLocalDatabaseHost(host) {
  if (!host) return true;
  const normalized = String(host).trim().toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

export function getHostFromUrl(urlString) {
  if (!urlString) return null;
  try {
    return new URL(urlString).hostname || null;
  } catch {
    return null;
  }
}

export function resolvePgSslConfig({
  connectionString,
  pgSsl = process.env.PGSSL,
  host,
} = {}) {
  const targetHost = getHostFromUrl(connectionString) || host || 'localhost';
  if (isLocalDatabaseHost(targetHost)) {
    return false;
  }

  let sslMode = '';
  if (connectionString) {
    try {
      sslMode = (new URL(connectionString).searchParams.get('sslmode') || '').trim().toLowerCase();
    } catch {
      const match = String(connectionString).match(/[?&]sslmode=([^&#]+)/i);
      sslMode = match ? match[1].trim().toLowerCase() : '';
    }
  }

  const sslFlagEnabled = String(pgSsl || '').trim().toLowerCase() === 'true';
  if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full' || sslFlagEnabled) {
    return { rejectUnauthorized: false };
  }

  return false;
}

export function buildPoolConfig(env = process.env) {
  const isTestEnv = env.NODE_ENV === 'test';

  if (isTestEnv) {
    const testUrl = env.TEST_DATABASE_URL;
    const devDbName = getDatabaseNameFromUrl(env.DATABASE_URL) || env.PGDATABASE || 'airport_db';
    const testDbName = getDatabaseNameFromUrl(testUrl) || env.PGDATABASE_TEST;

    assertTestDatabaseSafe(testDbName, devDbName);

    return {
      connectionString: testUrl,
    };
  }

  const ssl = resolvePgSslConfig({
    connectionString: env.DATABASE_URL,
    pgSsl: env.PGSSL,
    host: env.PGHOST,
  });

  const config = {
    connectionString: env.DATABASE_URL,
    // Fallback to discrete vars if DATABASE_URL isn't set (handy locally)
    host: env.PGHOST,
    port: env.PGPORT ? Number(env.PGPORT) : undefined,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    database: env.PGDATABASE,
  };

  if (ssl) {
    config.ssl = ssl;
  }

  return config;
}

const poolConfig = buildPoolConfig(process.env);

// A single shared pool. Every module (Ops Core, Booking, Baggage, etc.)
// imports this rather than opening its own connection — this IS the
// "one shared operational data layer" from the architecture doc, made
// concrete in code.
export const pool = new Pool(poolConfig);

export async function checkDbConnection() {
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT NOW() as now');
    return { ok: true, now: result.rows[0].now };
  } finally {
    client.release();
  }
}
