import { validateDbName, quoteIdentifier, validateResetConfig } from '../scripts/dbReset.js';

describe('dbReset database name validation and safety rules', () => {
  describe('validateDbName', () => {
    it('accepts valid database names with letters, digits, and underscores up to 63 chars', () => {
      expect(validateDbName('airport_db')).toBe('airport_db');
      expect(validateDbName('Airport123_dev')).toBe('Airport123_dev');
      expect(validateDbName('a')).toBe('a');
      const maxLen = 'a'.repeat(63);
      expect(validateDbName(maxLen)).toBe(maxLen);
    });

    it('rejects empty, non-string, over-length, or unsafe database names', () => {
      expect(() => validateDbName('')).toThrow(/Invalid database name/);
      expect(() => validateDbName(null)).toThrow(/Invalid database name/);
      expect(() => validateDbName(undefined)).toThrow(/Invalid database name/);
      expect(() => validateDbName('a'.repeat(64))).toThrow(/Invalid database name/);
      expect(() => validateDbName('airport-db')).toThrow(/Invalid database name/);
      expect(() => validateDbName('airport db')).toThrow(/Invalid database name/);
      expect(() => validateDbName('airport"db')).toThrow(/Invalid database name/);
      expect(() => validateDbName('airport;DROP TABLE users')).toThrow(/Invalid database name/);
      expect(() => validateDbName('airport.db')).toThrow(/Invalid database name/);
    });
  });

  describe('quoteIdentifier', () => {
    it('quotes valid database identifiers', () => {
      expect(quoteIdentifier('airport_db')).toBe('"airport_db"');
    });

    it('rejects invalid identifiers before quoting', () => {
      expect(() => quoteIdentifier('bad-name')).toThrow(/Invalid database name/);
    });
  });

  describe('validateResetConfig', () => {
    const validBase = {
      nodeEnv: 'development',
      argv: ['--yes'],
      databaseUrl: 'postgres://postgres:postgres@localhost:5432/airport_db',
    };

    it('accepts valid local development config', () => {
      const result = validateResetConfig(validBase);
      expect(result.dbName).toBe('airport_db');
      expect(result.quotedDb).toBe('"airport_db"');
    });

    it('accepts 127.0.0.1 as local host', () => {
      const result = validateResetConfig({
        ...validBase,
        databaseUrl: 'postgres://postgres:postgres@127.0.0.1:5432/airport_dev_2',
      });
      expect(result.dbName).toBe('airport_dev_2');
      expect(result.quotedDb).toBe('"airport_dev_2"');
    });

    it('refuses NODE_ENV=production', () => {
      expect(() => validateResetConfig({ ...validBase, nodeEnv: 'production' })).toThrow(
        /NODE_ENV=production/
      );
    });

    it('refuses missing --yes confirmation', () => {
      expect(() => validateResetConfig({ ...validBase, argv: [] })).toThrow(
        /without confirmation/
      );
    });

    it('refuses missing or invalid DATABASE_URL', () => {
      expect(() => validateResetConfig({ ...validBase, databaseUrl: '' })).toThrow(
        /DATABASE_URL is not set/
      );
      expect(() => validateResetConfig({ ...validBase, databaseUrl: 'not-a-url' })).toThrow(
        /not a valid URL/
      );
      expect(() =>
        validateResetConfig({ ...validBase, databaseUrl: 'postgres://postgres:postgres@localhost:5432/' })
      ).toThrow(/does not specify a database name/);
    });

    it('refuses _test databases', () => {
      expect(() =>
        validateResetConfig({
          ...validBase,
          databaseUrl: 'postgres://postgres:postgres@localhost:5432/airport_test',
        })
      ).toThrow(/ends with "_test"/);
    });

    it('refuses non-localhost hosts', () => {
      expect(() =>
        validateResetConfig({
          ...validBase,
          databaseUrl: 'postgres://postgres:postgres@db.example.com:5432/airport_db',
        })
      ).toThrow(/non-local host/);
    });

    it('rejects URLs with invalid database names (e.g. hyphens or injection characters)', () => {
      expect(() =>
        validateResetConfig({
          ...validBase,
          databaseUrl: 'postgres://postgres:postgres@localhost:5432/airport-db',
        })
      ).toThrow(/Invalid database name/);
      expect(() =>
        validateResetConfig({
          ...validBase,
          databaseUrl: 'postgres://postgres:postgres@localhost:5432/airport%20db',
        })
      ).toThrow(/Invalid database name/);
    });
  });
});
