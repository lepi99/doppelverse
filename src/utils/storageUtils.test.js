import { describe, expect, it } from 'vitest';
import { characterTypeSlug, validateImage } from './storageUtils';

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

describe('characterTypeSlug', () => {
  it('normalizes display labels into safe path segments', () => {
    expect(characterTypeSlug('Dog Breed')).toBe('dog-breed');
    expect(characterTypeSlug('Other Animals')).toBe('other-animals');
    expect(characterTypeSlug('  Historic Figure  ')).toBe('historic-figure');
  });

  it('falls back to other when empty or punctuation-only', () => {
    expect(characterTypeSlug('')).toBe('other');
    expect(characterTypeSlug('///')).toBe('other');
  });
});
