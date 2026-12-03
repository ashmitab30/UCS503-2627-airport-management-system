// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiFetch, SESSION_EXPIRED_KEY, SESSION_EXPIRED_MESSAGE } from './client.js';

describe('apiFetch 401 session expiration handling', () => {
  const originalFetch = globalThis.fetch;
  const originalLocation = window.location;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    delete window.location;
    window.location = {
      pathname: '/admin/gates',
      assign: vi.fn(),
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.location = originalLocation;
    vi.restoreAllMocks();
  });

  it('clears token, stores expired message, and redirects to /login?expired=1 on 401 with token', async () => {
    window.localStorage.setItem('ams_token', 'stale-jwt');
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Invalid or expired token' }),
    });

    await expect(apiFetch('/gates', { token: 'stale-jwt' })).rejects.toThrow('Invalid or expired token');

    expect(window.localStorage.getItem('ams_token')).toBeNull();
    expect(window.sessionStorage.getItem(SESSION_EXPIRED_KEY)).toBe(SESSION_EXPIRED_MESSAGE);
    expect(window.location.assign).toHaveBeenCalledWith('/login?expired=1');
  });

  it('does not redirect on 401 from /auth/login', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Invalid email or password' }),
    });

    await expect(
      apiFetch('/auth/login', { method: 'POST', body: { email: 'a@b.com', password: 'wrong' } })
    ).rejects.toThrow('Invalid email or password');

    expect(window.location.assign).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SESSION_EXPIRED_KEY)).toBeNull();
  });
});
