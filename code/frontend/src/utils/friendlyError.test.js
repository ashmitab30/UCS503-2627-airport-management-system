import { describe, it, expect, vi, afterEach } from 'vitest';
import { friendlyError } from './friendlyError.js';

describe('friendlyError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the server message for 4xx API errors with a short readable message and logs the error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = Object.assign(new Error('Gate A1 already exists at this airport'), { status: 409 });

    expect(friendlyError(err)).toBe('Gate A1 already exists at this airport');
    expect(spy).toHaveBeenCalledWith(err);
  });

  it('returns the default fallback for 5xx API errors', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = Object.assign(new Error('Internal database error'), { status: 500 });

    expect(friendlyError(err)).toBe('Something went wrong. Try again.');
    expect(spy).toHaveBeenCalledWith(err);
  });

  it('returns the fallback for non-API errors without a status', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new TypeError('Failed to fetch');

    expect(friendlyError(err)).toBe('Something went wrong. Try again.');
    expect(spy).toHaveBeenCalledWith(err);
  });

  it('returns the fallback for generic Request failed: 4xx messages or overly long/multiline messages', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(friendlyError(Object.assign(new Error('Request failed: 400'), { status: 400 }))).toBe(
      'Something went wrong. Try again.'
    );
    expect(friendlyError(Object.assign(new Error('x'.repeat(201)), { status: 400 }))).toBe(
      'Something went wrong. Try again.'
    );
    expect(friendlyError(Object.assign(new Error('line1\nline2'), { status: 422 }))).toBe(
      'Something went wrong. Try again.'
    );
  });

  it('supports a custom fallback when provided', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('boom');

    expect(friendlyError(err, 'Custom fallback')).toBe('Custom fallback');
  });
});
