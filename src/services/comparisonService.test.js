import { describe, expect, it } from 'vitest';
import { SCORE_WEIGHTS, findSharedValue, getAnimalMatchScores } from './comparisonService';

describe('findSharedValue', () => {
  it('matches exactly on normalized text, ignoring case and parenthetical notes', () => {
    expect(findSharedValue(['Long', 'Oval'], 'Long (Egg-shaped)')).toBe('Long');
    expect(findSharedValue(['Long'], 'long')).toBe('Long');
    expect(findSharedValue(['Oval', 'Long'], ['Narrow', 'Long'])).toBe('Long');
  });

  it('does not match substrings', () => {
    expect(findSharedValue(['Long'], 'Oblong')).toBeNull();
    expect(findSharedValue(['Round'], 'Rounded / Domed')).toBeNull();
    expect(findSharedValue(['Wide'], 'Wide-set')).toBeNull();
  });

  it('handles missing values', () => {
    expect(findSharedValue([], 'Long')).toBeNull();
    expect(findSharedValue(['Long'], undefined)).toBeNull();
    expect(findSharedValue(undefined, 'Long')).toBeNull();
  });
});

describe('getAnimalMatchScores', () => {
  const human = {
    features: {
      'Face/Head Shape': { Shape: ['Long', 'Oval'] },
      Eyes: { Size: ['Large'] },
    },
  };

  it('sorts matches by weighted feature overlap', () => {
    const matches = getAnimalMatchScores(human, [
      { name: 'Round dog', type: 'Dog', features: { 'Face/Head Shape': { Shape: 'Round' } } },
      { name: 'Long cat', type: 'Cat', features: { 'Face/Head Shape': { Shape: 'Long (oval)' }, Eyes: { Size: 'Large' } } },
    ]);

    expect(matches.map(match => match.name)).toEqual(['Long cat', 'Round dog']);
    expect(matches[0].score).toBeGreaterThan(matches[1].score);
  });

  it('reports a percentage of the achievable score and the matched features', () => {
    const [best, other] = getAnimalMatchScores(human, [
      { name: 'Long cat', type: 'Cat', photo: '/animals/cat.jpg', features: { 'Face/Head Shape': { Shape: ['Long'] }, Eyes: { Size: ['Large'] } } },
      { name: 'Shape only', type: 'Dog', features: { 'Face/Head Shape': { Shape: ['Oval'] }, Eyes: { Size: ['Small'] } } },
    ]);

    expect(best.percent).toBe(100);
    expect(best.score).toBe(SCORE_WEIGHTS['Face/Head Shape'] + SCORE_WEIGHTS.Eyes);
    expect(best.photo).toBe('/animals/cat.jpg');
    expect(best.matches).toEqual([
      { category: 'Face/Head Shape', feature: 'Shape', value: 'Long' },
      { category: 'Eyes', feature: 'Size', value: 'Large' },
    ]);
    expect(other.percent).toBe(Math.round((30 / 50) * 100));
  });

  it('splits a category weight across the sub-features the human provides', () => {
    const profile = { features: { Eyes: { Size: ['Large'], Shape: ['Round'] } } };
    const [match] = getAnimalMatchScores(profile, [
      { name: 'A', type: 'Dog', features: { Eyes: { Size: ['Large'], Shape: ['Almond-shaped'] } } },
    ]);
    expect(match.score).toBe(SCORE_WEIGHTS.Eyes / 2);
    expect(match.percent).toBe(50);
  });

  it('ignores unweighted categories and empty option lists', () => {
    const profile = { features: { 'Skin & Facial Texture': { Texture: ['Smooth'] }, Eyes: { Size: [] } } };
    const [match] = getAnimalMatchScores(profile, [
      { name: 'A', type: 'Dog', features: { 'Skin & Facial Texture': { Texture: ['Smooth'] }, Eyes: { Size: ['Large'] } } },
    ]);
    expect(match.score).toBe(0);
    expect(match.percent).toBe(0);
    expect(match.matches).toEqual([]);
  });

  it('breaks ties by matched features, then name, and supports a limit', () => {
    const profile = { features: { Nose: { Shape: ['Flat'] } } };
    const animals = [
      { name: 'Zed', type: 'Dog', features: { Nose: { Shape: ['Flat'] } } },
      { name: 'Abe', type: 'Dog', features: { Nose: { Shape: ['Flat'] } } },
      { name: 'Nope', type: 'Dog', features: { Nose: { Shape: ['Straight'] } } },
    ];
    expect(getAnimalMatchScores(profile, animals).map(m => m.name)).toEqual(['Abe', 'Zed', 'Nope']);
    expect(getAnimalMatchScores(profile, animals, { limit: 2 })).toHaveLength(2);
  });

  it('tolerates animals without features', () => {
    const [match] = getAnimalMatchScores(human, [{ name: 'Blob', type: 'Ocean Animal' }]);
    expect(match.score).toBe(0);
  });
});
