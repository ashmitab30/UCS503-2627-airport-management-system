import { pool } from '../src/db/pool.js';
import { getPendingMigrations } from '../src/db/migrations.js';

describe('getPendingMigrations', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('returns an empty list when all migrations are applied', async () => {
    const pending = await getPendingMigrations(pool);
    expect(pending).toEqual([]);
  });

  it('returns a migration filename when it is removed from schema_migrations', async () => {
    const { rows } = await pool.query(
      'SELECT version, applied_at FROM schema_migrations ORDER BY version DESC LIMIT 1'
    );
    expect(rows.length).toBe(1);
    const { version, applied_at } = rows[0];

    await pool.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
    try {
      const pending = await getPendingMigrations(pool);
      expect(pending).toEqual([version]);
    } finally {
      await pool.query(
        'INSERT INTO schema_migrations (version, applied_at) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
        [version, applied_at]
      );
    }
  });
});
