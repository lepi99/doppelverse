import { describe, expect, it } from 'vitest';
import lib from '../../functions/lib.js';

const { FEATURE_KEYS, sanitizeFeatureProfile, rateLimitDocId, nextQuotaCount, refundedQuotaCount, isRetryableStatus, retryDelayMs } = lib;

describe('sanitizeFeatureProfile', () => {
  it('keeps known categories with values between 0 and 1', () => {
    expect(sanitizeFeatureProfile({ eyes: 0.4, nose: 0, jaw: 1 })).toEqual({ eyes: 0.4, nose: 0, jaw: 1 });
  });

  it('drops unknown keys, out-of-range values, and non-numbers', () => {
    expect(sanitizeFeatureProfile({
      eyes: 1.5,
      nose: -0.1,
      mouth: '0.5',
      ears: NaN,
      hair: null,
      injected: 0.5,
      headShape: 0.9,
    })).toEqual({ headShape: 0.9 });
  });

  it('returns an empty profile for invalid input', () => {
    for (const value of [undefined, null, 'x', 5, [0.1, 0.2]]) {
      expect(sanitizeFeatureProfile(value)).toEqual({});
    }
  });

  it('exposes the documented categories', () => {
    expect(FEATURE_KEYS).toHaveLength(10);
  });
});

describe('rate limiting helpers', () => {
  it('builds one document id per user per UTC day', () => {
    const late = new Date('2026-12-02T23:59:59Z');
    const early = new Date('2026-12-03T00:00:01Z');
    expect(rateLimitDocId('u1', late)).toBe('findDoppel_u1_2026-12-02');
    expect(rateLimitDocId('u1', early)).toBe('findDoppel_u1_2026-12-03');
    expect(rateLimitDocId('u2', late)).not.toBe(rateLimitDocId('u1', late));
  });

  it('increments until the limit is reached', () => {
    expect(nextQuotaCount(undefined, 3)).toBe(1);
    expect(nextQuotaCount(0, 3)).toBe(1);
    expect(nextQuotaCount(2, 3)).toBe(3);
    expect(nextQuotaCount(3, 3)).toBeNull();
    expect(nextQuotaCount(10, 3)).toBeNull();
  });

  it('ignores corrupt counters', () => {
    expect(nextQuotaCount('abc', 3)).toBe(1);
    expect(nextQuotaCount(-5, 3)).toBe(1);
  });

  it('refunds one call but never goes below zero', () => {
    expect(refundedQuotaCount(3)).toBe(2);
    expect(refundedQuotaCount(1)).toBe(0);
    expect(refundedQuotaCount(0)).toBe(0);
    expect(refundedQuotaCount(undefined)).toBe(0);
    expect(refundedQuotaCount(-4)).toBe(0);
  });
});

describe('Gemini retry helpers', () => {
  it('retries rate limits and server errors only', () => {
    for (const status of [429, 500, 502, 503, 599]) {
      expect(isRetryableStatus(status)).toBe(true);
    }
    for (const status of [200, 400, 401, 403, 404]) {
      expect(isRetryableStatus(status)).toBe(false);
    }
  });

  it('backs off exponentially', () => {
    expect(retryDelayMs(0)).toBe(500);
    expect(retryDelayMs(1)).toBe(1000);
  });
});
