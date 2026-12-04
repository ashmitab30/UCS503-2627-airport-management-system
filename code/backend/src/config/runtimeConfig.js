const KNOWN_DEFAULT_JWT_SECRETS = new Set([
  'my_local_dev_secret_123',
  'change_me_before_week_2',
  'change_me',
  'secret',
  'dev_secret',
  'jwt_secret',
]);

const KNOWN_DEFAULT_QR_SECRETS = new Set([
  'meridian_qr_secret_dev_local_2026',
  'change_me_qr_signing_secret_dev',
]);

export const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;

export function parseAllowedOrigins(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return [];
  return rawValue
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Resolves CORS origin setting for Express and Socket.IO.
 * - Production: uses CLIENT_ORIGIN (comma-separated, falling back to FRONTEND_URL if unset),
 *   never allows wildcards ('*'), and returns false if no valid origins are configured.
 * - Non-production: preserves existing local dev behavior.
 */
export function resolveCorsOrigin({
  nodeEnv = process.env.NODE_ENV,
  clientOrigin = process.env.CLIENT_ORIGIN,
  frontendUrl = process.env.FRONTEND_URL,
} = {}) {
  if (nodeEnv === 'production') {
    const raw = clientOrigin || frontendUrl || '';
    const origins = parseAllowedOrigins(raw).filter((origin) => origin !== '*');
    return origins.length > 0 ? origins : false;
  }

  const configured = parseAllowedOrigins(clientOrigin || frontendUrl || '');
  if (configured.length > 0) {
    return Array.from(
      new Set([...configured, 'http://localhost:5173', 'http://127.0.0.1:5173'])
    );
  }
  return '*';
}

/**
 * Validates required secrets on server startup.
 * Throws a descriptive Error if configuration is unsafe.
 */
export function validateProductionConfig(env = process.env) {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || typeof jwtSecret !== 'string' || !jwtSecret.trim()) {
    throw new Error('Refusing to start because JWT_SECRET is missing');
  }

  if (env.NODE_ENV === 'production') {
    const normalizedJwt = jwtSecret.trim();
    const lowerJwt = normalizedJwt.toLowerCase();

    if (normalizedJwt.length < MIN_PRODUCTION_JWT_SECRET_LENGTH) {
      throw new Error(
        `Refusing to start in production because JWT_SECRET must be at least ${MIN_PRODUCTION_JWT_SECRET_LENGTH} characters long`
      );
    }

    if (
      KNOWN_DEFAULT_JWT_SECRETS.has(normalizedJwt) ||
      KNOWN_DEFAULT_JWT_SECRETS.has(lowerJwt) ||
      lowerJwt.includes('placeholder') ||
      lowerJwt.includes('change_me')
    ) {
      throw new Error('Refusing to start in production with a default or placeholder JWT_SECRET');
    }

    const qrSecret = env.QR_SIGNING_SECRET;
    const normalizedQr = typeof qrSecret === 'string' ? qrSecret.trim() : '';
    const lowerQr = normalizedQr.toLowerCase();
    if (
      !normalizedQr ||
      KNOWN_DEFAULT_QR_SECRETS.has(normalizedQr) ||
      lowerQr.includes('change_me') ||
      lowerQr.includes('placeholder')
    ) {
      throw new Error(
        'Refusing to start in production with missing or default QR_SIGNING_SECRET'
      );
    }
  }
}
