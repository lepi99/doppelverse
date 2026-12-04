import { describe, expect, it } from 'vitest';
import { validateImage } from './storageUtils';

describe('validateImage', () => {
  it('accepts supported images under the size limit', () => {
    expect(() => validateImage({ type: 'image/webp', size: 1024 })).not.toThrow();
  });

  it('rejects unsupported file types', () => {
    expect(() => validateImage({ type: 'application/pdf', size: 1024 })).toThrow('JPEG, PNG, or WebP');
  });

  it('rejects oversized files', () => {
    expect(() => validateImage({ type: 'image/png', size: 9 * 1024 * 1024 })).toThrow('smaller than 8 MB');
  });
});
