const DEFAULT_FALLBACK = 'Something went wrong. Try again.';

/**
 * Returns a user-safe error message and logs the original error.
 * Shows the server message only when it came from an API response with
 * status < 500 and a short, single-line human-readable message.
 */
export function friendlyError(err, fallback = DEFAULT_FALLBACK) {
  console.error(err);
  const status = err?.status;
  const msg = typeof err?.message === 'string' ? err.message.trim() : '';
  const isClientApiError = typeof status === 'number' && status >= 400 && status < 500;
  const isShortReadable =
    msg.length > 0 &&
    msg.length <= 200 &&
    !msg.includes('\n') &&
    !/^Request failed:\s*\d+$/i.test(msg);

  if (isClientApiError && isShortReadable) {
    return msg;
  }
  return fallback;
}
