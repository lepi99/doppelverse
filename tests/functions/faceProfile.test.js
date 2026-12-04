import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import faceProfile from '../../functions/faceProfile.js';
import { buildFaceVocabulary } from '../../scripts/face-vocabulary-lib.mjs';
import { SCORE_WEIGHTS } from '../../src/services/comparisonService.js';

const { MAX_VALUES_PER_FEATURE, buildFacePrompt, buildFaceSchema, countFeatures, decodeFaceProfile } = faceProfile;
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

const vocabulary = {
  'Face/Head Shape': { Shape: ['Long', 'Oval', 'Round'] },
  'Ears (hears)': { Size: ['Small', 'Large'], Shape: ['Pointed', 'Rounded'] },
};

describe('buildFaceSchema', () => {
  const { responseSchema, keyMap } = buildFaceSchema(vocabulary);

  it('uses positional property keys with the allowed values as enums', () => {
    const features = responseSchema.properties.features.properties;
    expect(Object.keys(features)).toEqual(['c0', 'c1']);
    expect(features.c0.properties.f0).toMatchObject({ type: 'ARRAY', items: { type: 'STRING', enum: ['Long', 'Oval', 'Round'] } });
    expect(features.c1.properties.f1.items.enum).toEqual(['Pointed', 'Rounded']);
    expect(JSON.stringify(responseSchema)).not.toContain('"Ears (hears)":');
  });

  it('requires only the face-visible flag', () => {
    expect(responseSchema.required).toEqual(['faceVisible']);
    expect(responseSchema.properties.faceVisible.type).toBe('BOOLEAN');
  });

  it('remembers how to map keys back to names', () => {
    expect(keyMap.c1.name).toBe('Ears (hears)');
    expect(keyMap.c1.features.f0.name).toBe('Size');
  });
});

describe('decodeFaceProfile', () => {
  const { keyMap } = buildFaceSchema(vocabulary);

  it('maps positional answers back to names', () => {
    const raw = { faceVisible: true, features: { c0: { f0: ['Oval'] }, c1: { f0: ['Small'], f1: ['Rounded'] } } };
    expect(decodeFaceProfile(raw, keyMap)).toEqual({
      'Face/Head Shape': { Shape: ['Oval'] },
      'Ears (hears)': { Size: ['Small'], Shape: ['Rounded'] },
    });
  });

  it('drops values outside the vocabulary, duplicates, and extras beyond the cap', () => {
    const raw = { features: { c0: { f0: ['Square', 'Oval', 'Oval', 'Long', 'Round'] }, c9: { f0: ['x'] }, c1: { f0: 'Small', f1: [] } } };
    const profile = decodeFaceProfile(raw, keyMap);
    expect(profile).toEqual({ 'Face/Head Shape': { Shape: ['Oval', 'Long'] } });
    expect(profile['Face/Head Shape'].Shape).toHaveLength(MAX_VALUES_PER_FEATURE);
  });

  it('returns an empty profile for malformed output', () => {
    for (const raw of [null, undefined, 'text', 5, {}, { features: null }, { features: 'x' }]) {
      expect(decodeFaceProfile(raw, keyMap)).toEqual({});
    }
  });

  it('counts features', () => {
    expect(countFeatures({ A: { x: ['1'], y: ['2'] }, B: { z: ['3'] } })).toBe(3);
    expect(countFeatures({})).toBe(0);
  });
});

describe('buildFacePrompt', () => {
  it('forbids identification and sensitive inferences', () => {
    const prompt = buildFacePrompt();
    expect(prompt).toMatch(/Do not identify the person/);
    expect(prompt).toMatch(/ethnicity, age, gender, health/);
    expect(prompt).toMatch(/faceVisible to false/);
  });
});

describe('shared vocabulary', () => {
  const map = read('public/characterization_map.json');

  it('functions/faceVocabulary.json is in sync (run `npm run sync:vocabulary` to update it)', () => {
    expect(read('functions/faceVocabulary.json')).toEqual(buildFaceVocabulary(map));
  });

  it('covers every scored category with at least one feature', () => {
    for (const category of Object.keys(SCORE_WEIGHTS)) {
      expect(Object.keys(map[category] || {}).length, category).toBeGreaterThan(0);
    }
  });

  it('builds a schema for the real vocabulary', () => {
    const { responseSchema, keyMap } = buildFaceSchema(read('functions/faceVocabulary.json'));
    expect(Object.keys(responseSchema.properties.features.properties)).toHaveLength(Object.keys(SCORE_WEIGHTS).length);
    expect(Object.keys(keyMap)).toHaveLength(Object.keys(SCORE_WEIGHTS).length);
  });
});
