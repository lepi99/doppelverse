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
    const profile = {
      features: {
        'Skin & Facial Texture': { Texture: ['Smooth'] },
        'Eye Details': { 'Epicanthic Fold': ['Present'] },
        Eyes: { Size: [] },
      },
    };
    const [match] = getAnimalMatchScores(profile, [
      {
        name: 'A',
        type: 'Dog',
        features: {
          'Skin & Facial Texture': { Texture: ['Smooth'] },
          'Eye Details': { 'Epicanthic Fold': ['Present'] },
          Eyes: { Size: ['Large'] },
        },
      },
    ]);
    expect(match.score).toBe(0);
    expect(match.percent).toBe(0);
    expect(match.matches).toEqual([]);
  });

  it('scores fine facial-geometry categories (Eyebrows, Lips, Nose Details, Chin Details, Hairline) when present', () => {
    const profile = {
      features: {
        Eyebrows: { 'Shape/Arch': ['Arched (High/Soft)'], Thickness: ['Thick / Bushy'] },
        Lips: { Fullness: ['Full'] },
        'Nose Details': { 'Nose Tip': ['Pointed'] },
        'Chin Details': { 'Cleft Chin': ['Present'] },
        Hairline: { Shape: ["Widow's Peak"] },
      },
    };
    const [exact, mismatch] = getAnimalMatchScores(profile, [
      {
        name: 'Exact',
        type: 'Human',
        features: {
          Eyebrows: { 'Shape/Arch': ['Arched (High/Soft)'], Thickness: ['Thick / Bushy'] },
          Lips: { Fullness: ['Full'] },
          'Nose Details': { 'Nose Tip': ['Pointed'] },
          'Chin Details': { 'Cleft Chin': ['Present'] },
          Hairline: { Shape: ["Widow's Peak"] },
        },
      },
      {
        name: 'Different',
        type: 'Human',
        features: {
          Eyebrows: { 'Shape/Arch': ['Straight'], Thickness: ['Thin / Sparse'] },
          Lips: { Fullness: ['Thin'] },
          'Nose Details': { 'Nose Tip': ['Bulbous'] },
          'Chin Details': { 'Cleft Chin': ['Absent'] },
          Hairline: { Shape: ['Rounded'] },
        },
      },
    ]);
    expect(exact.name).toBe('Exact');
    expect(exact.percent).toBe(100);
    expect(exact.matches).toHaveLength(6);
    expect(mismatch.percent).toBe(0);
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

  it('scores fairly when a candidate dataset naturally omits categories (e.g., marble statues without hair)', () => {
    const richHuman = {
      features: {
        'Face/Head Shape': { Shape: ['Oval'] },
        Eyes: { Size: ['Large'], Color: ['Dark (Brown/Black)'] },
        Hair: { Color: ['Black'], Length: ['Long'] },
      },
    };
    const [statue] = getAnimalMatchScores(richHuman, [
      { name: 'Venus', type: 'Statue', features: { 'Face/Head Shape': { Shape: ['Oval'] }, Eyes: { Size: ['Large'] } } },
    ]);
    expect(statue.percent).toBe(100);
  });

  it('prefers specific single-value matches over overly broad catch-all value lists', () => {
    const profile = { features: { 'Face/Head Shape': { Shape: ['Oval'] } } };
    const ranked = getAnimalMatchScores(profile, [
      { name: 'Catch-all', type: 'Dog', features: { 'Face/Head Shape': { Shape: ['Oval', 'Long', 'Round', 'Square'] } } },
      { name: 'Specific', type: 'Dog', features: { 'Face/Head Shape': { Shape: ['Oval'] } } },
    ]);
    expect(ranked.map((m) => m.name)).toEqual(['Specific', 'Catch-all']);
    expect(ranked[0].percent).toBe(100);
    expect(ranked[1].percent).toBeLessThan(100);
  });

  it('prevents a 1-feature stub from outranking a multi-category match with strong overlap', () => {
    const profile = {
      features: {
        'Face/Head Shape': { Shape: ['Oval'] },
        Eyes: { Size: ['Large'] },
        Nose: { Shape: ['Straight'] },
        Mouth: { 'Shape & Size': ['Wide'] },
      },
    };
    const ranked = getAnimalMatchScores(profile, [
      { name: 'Tiny stub', type: 'Statue', features: { Mouth: { 'Shape & Size': ['Wide'] } } },
      {
        name: 'Rich match',
        type: 'Statue',
        features: {
          'Face/Head Shape': { Shape: ['Oval'] },
          Eyes: { Size: ['Large'] },
          Nose: { Shape: ['Straight'] },
          Mouth: { 'Shape & Size': ['Narrow'] },
        },
      },
    ]);
    expect(ranked[0].name).toBe('Rich match');
  });
});
