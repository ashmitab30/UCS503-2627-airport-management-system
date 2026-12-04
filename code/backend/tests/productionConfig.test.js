import {
  parseAllowedOrigins,
  resolveCorsOrigin,
  validateProductionConfig,
} from '../src/config/runtimeConfig.js';
import {
  isLocalDatabaseHost,
  resolvePgSslConfig,
  buildPoolConfig,
} from '../src/db/pool.js';
import { assertSeedAllowed } from '../scripts/seed.js';
import { app } from '../src/index.js';

describe('Production Configuration, SSL, CORS, Proxy, and Seed Guards', () => {
  describe('PostgreSQL SSL configuration (resolvePgSslConfig & buildPoolConfig)', () => {
    it('enables SSL for remote host when connection string has sslmode=require', () => {
      const ssl = resolvePgSslConfig({
        connectionString: 'postgres://user:pass@ep-cool-host.neon.tech/neondb?sslmode=require',
        pgSsl: undefined,
      });
      expect(ssl).toEqual({ rejectUnauthorized: false });
    });

    it('enables SSL for remote host when PGSSL=true is set', () => {
      const ssl = resolvePgSslConfig({
        connectionString: 'postgres://user:pass@ep-cool-host.neon.tech/neondb',
        pgSsl: 'true',
      });
      expect(ssl).toEqual({ rejectUnauthorized: false });
    });

    it('does not enable SSL for local hosts even if sslmode=require or PGSSL=true', () => {
      expect(
        resolvePgSslConfig({
          connectionString: 'postgres://user:pass@localhost:5432/airport_db?sslmode=require',
          pgSsl: 'true',
        })
      ).toBe(false);

      expect(
        resolvePgSslConfig({
          connectionString: 'postgres://user:pass@127.0.0.1:5432/airport_db',
          pgSsl: 'true',
        })
      ).toBe(false);

      expect(isLocalDatabaseHost('::1')).toBe(true);
      expect(isLocalDatabaseHost('ep-cool-host.neon.tech')).toBe(false);
    });

    it('does not enable SSL for remote host when neither sslmode=require nor PGSSL=true is set', () => {
      const ssl = resolvePgSslConfig({
        connectionString: 'postgres://user:pass@postgres:5432/airport_db',
        pgSsl: 'false',
      });
      expect(ssl).toBe(false);
    });

    it('attaches ssl to pool config in non-test environments when required and omits for local', () => {
      const remoteCfg = buildPoolConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require',
      });
      expect(remoteCfg.ssl).toEqual({ rejectUnauthorized: false });

      const localCfg = buildPoolConfig({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://user:pass@localhost:5432/airport_db',
      });
      expect(localCfg.ssl).toBeUndefined();
    });
  });

  describe('CORS origin parsing (parseAllowedOrigins & resolveCorsOrigin)', () => {
    it('parses comma-separated origins, trims whitespace, and strips trailing slashes', () => {
      expect(
        parseAllowedOrigins(' https://app.example.com/ , https://admin.example.com/// , ')
      ).toEqual(['https://app.example.com', 'https://admin.example.com']);
    });

    it('allows CLIENT_ORIGIN comma-separated origins in production and rejects wildcards', () => {
      expect(
        resolveCorsOrigin({
          nodeEnv: 'production',
          clientOrigin: 'https://meridian.onrender.com/, https://ops.meridian.example.com',
        })
      ).toEqual(['https://meridian.onrender.com', 'https://ops.meridian.example.com']);

      expect(
        resolveCorsOrigin({
          nodeEnv: 'production',
          clientOrigin: '*, https://meridian.onrender.com',
        })
      ).toEqual(['https://meridian.onrender.com']);

      expect(
        resolveCorsOrigin({
          nodeEnv: 'production',
          clientOrigin: '*',
        })
      ).toBe(false);

      expect(
        resolveCorsOrigin({
          nodeEnv: 'production',
          clientOrigin: '',
          frontendUrl: '',
        })
      ).toBe(false);
    });

    it('preserves development CORS behavior', () => {
      expect(
        resolveCorsOrigin({
          nodeEnv: 'development',
          clientOrigin: '',
          frontendUrl: '',
        })
      ).toBe('*');

      expect(
        resolveCorsOrigin({
          nodeEnv: 'development',
          frontendUrl: 'http://localhost:5173',
        })
      ).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
    });
  });

  describe('Production JWT_SECRET & QR_SIGNING_SECRET validation', () => {
    const validProdJwt = 'prod_jwt_signing_key_with_more_than_32_characters_ok';
    const validProdQr = 'prod_qr_signing_key_with_more_than_32_characters_ok';

    it('refuses missing JWT_SECRET in any environment', () => {
      expect(() => validateProductionConfig({ NODE_ENV: 'development', JWT_SECRET: '' })).toThrow(
        /JWT_SECRET is missing/i
      );
      expect(() => validateProductionConfig({ NODE_ENV: 'production' })).toThrow(
        /JWT_SECRET is missing/i
      );
    });

    it('refuses short JWT_SECRET (< 32 chars) in production', () => {
      expect(() =>
        validateProductionConfig({
          NODE_ENV: 'production',
          JWT_SECRET: 'short_secret_31_characters_long',
          QR_SIGNING_SECRET: validProdQr,
        })
      ).toThrow(/at least 32 characters/i);
    });

    it('refuses known default or placeholder JWT_SECRET in production', () => {
      expect(() =>
        validateProductionConfig({
          NODE_ENV: 'production',
          JWT_SECRET: 'change_me_before_week_2_extended_to_32_plus_chars',
          QR_SIGNING_SECRET: validProdQr,
        })
      ).toThrow(/default or placeholder JWT_SECRET/i);

      expect(() =>
        validateProductionConfig({
          NODE_ENV: 'production',
          JWT_SECRET: 'this_is_a_placeholder_secret_that_is_over_32_chars',
          QR_SIGNING_SECRET: validProdQr,
        })
      ).toThrow(/default or placeholder JWT_SECRET/i);
    });

    it('accepts strong non-default secrets in production', () => {
      expect(() =>
        validateProductionConfig({
          NODE_ENV: 'production',
          JWT_SECRET: validProdJwt,
          QR_SIGNING_SECRET: validProdQr,
        })
      ).not.toThrow();
    });
  });

  describe('Express trust proxy setting', () => {
    it('sets trust proxy to 1 for reverse proxy deployments (e.g. Render)', () => {
      expect(app.get('trust proxy')).toBe(1);
    });
  });

  describe('Seed remote and production guards (assertSeedAllowed)', () => {
    it('allows local database without ALLOW_REMOTE_SEED in development', () => {
      expect(() =>
        assertSeedAllowed({
          nodeEnv: 'development',
          databaseUrl: 'postgres://user:pass@localhost:5432/airport_db',
          allowRemoteSeed: undefined,
        })
      ).not.toThrow();
    });

    it('refuses non-local database without ALLOW_REMOTE_SEED=yes', () => {
      expect(() =>
        assertSeedAllowed({
          nodeEnv: 'development',
          databaseUrl: 'postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require',
          allowRemoteSeed: undefined,
        })
      ).toThrow(/ALLOW_REMOTE_SEED=yes/i);

      expect(() =>
        assertSeedAllowed({
          nodeEnv: 'development',
          databaseUrl: 'postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require',
          allowRemoteSeed: 'true',
        })
      ).toThrow(/ALLOW_REMOTE_SEED=yes/i);
    });

    it('allows non-local database when ALLOW_REMOTE_SEED=yes is explicitly passed', () => {
      expect(() =>
        assertSeedAllowed({
          nodeEnv: 'development',
          databaseUrl: 'postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require',
          allowRemoteSeed: 'yes',
        })
      ).not.toThrow();
    });

    it('still refuses NODE_ENV=production without --force even when ALLOW_REMOTE_SEED=yes', () => {
      expect(() =>
        assertSeedAllowed({
          nodeEnv: 'production',
          force: false,
          argv: [],
          databaseUrl: 'postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require',
          allowRemoteSeed: 'yes',
        })
      ).toThrow(/Refusing to run seed script in production without --force/i);
    });

    it('allows NODE_ENV=production against remote DB only when both --force and ALLOW_REMOTE_SEED=yes are set', () => {
      expect(() =>
        assertSeedAllowed({
          nodeEnv: 'production',
          force: true,
          argv: ['--force'],
          databaseUrl: 'postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require',
          allowRemoteSeed: 'yes',
        })
      ).not.toThrow();
    });
  });
});
