import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCORE_WEIGHTS, getAnimalMatchScores } from '../../src/services/comparisonService.js';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const map = read('public/characterization_map.json');
const animals = read('public/characterization.json');
const human = read('public/humans_characterization.json')[0];

describe('characterization.json', () => {
  it('has uniquely named animals', () => {
    const names = animals.map((animal) => animal.name);
    expect(new Set(names).size).toBe(names.length);
    expect(animals.length).toBeGreaterThan(0);
  });

  it('stores every scored feature as exact vocabulary values (arrays)', () => {
    const problems = [];
    for (const animal of animals) {
      for (const category of Object.keys(SCORE_WEIGHTS)) {
        for (const [feature, values] of Object.entries(animal.features?.[category] || {})) {
          if (!Array.isArray(values) || !values.length) {
            problems.push(`${animal.name} ${category}>${feature}: not a non-empty array`);
            continue;
          }
          for (const value of values) {
            if (!map[category]?.[feature]?.includes(value)) problems.push(`${animal.name} ${category}>${feature}: "${value}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('gives every animal photo a credit', () => {
    const missing = animals.filter((animal) => animal.photo && !animal.photo_credit).map((animal) => animal.name);
    expect(missing).toEqual([]);
  });

  it('links only animals that exist to photos that exist, and every mapped animal is linked', () => {
    const mapping = read('scripts/animal-photo-map.json');
    const mappedNames = Object.keys(mapping).filter((name) => !name.startsWith('_'));
    const names = new Set(animals.map((animal) => animal.name));
    const linked = animals.filter((animal) => animal.photo);

    expect(mappedNames.filter((name) => !names.has(name))).toEqual([]);
    expect(linked.map((animal) => animal.name).sort()).toEqual([...mappedNames].sort());
    for (const animal of linked) {
      expect(existsSync(`public${animal.photo}`), animal.photo).toBe(true);
      expect(existsSync(`assets/animals-original/${mapping[animal.name].source}`), mapping[animal.name].source).toBe(true);
    }
  });

  it('is rankable: the sample human gets a spread of scores', () => {
    const ranked = getAnimalMatchScores(human, animals);
    expect(ranked).toHaveLength(animals.length);
    expect(ranked[0].percent).toBeGreaterThan(ranked.at(-1).percent);
    expect(ranked[0].percent).toBeLessThanOrEqual(100);
  });
});

describe('cartoons_characterization.json (public-domain cartoons)', () => {
  const cartoons = read('public/cartoons_characterization.json');

  it('has uniquely named cartoons, each with a category', () => {
    expect(cartoons.length).toBeGreaterThan(0);
    expect(new Set(cartoons.map((cartoon) => cartoon.name)).size).toBe(cartoons.length);
    for (const cartoon of cartoons) expect(cartoon.type, cartoon.name).toBeTruthy();
  });

  it('stores every scored feature as exact vocabulary values', () => {
    const problems = [];
    for (const cartoon of cartoons) {
      for (const category of Object.keys(SCORE_WEIGHTS)) {
        for (const [feature, values] of Object.entries(cartoon.features?.[category] || {})) {
          for (const value of values) {
            if (!map[category]?.[feature]?.includes(value)) problems.push(`${cartoon.name} ${category}>${feature}: "${value}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('is rankable: the sample human gets a spread of scores', () => {
    const ranked = getAnimalMatchScores(human, cartoons);
    expect(ranked).toHaveLength(cartoons.length);
    expect(ranked[0].percent).toBeGreaterThan(ranked.at(-1).percent);
    expect(ranked[0].percent).toBeLessThanOrEqual(100);
  });
});

describe('statues_characterization.json (famous statues)', () => {
  const statues = read('public/statues_characterization.json');

  it('has uniquely named statues, each with a category', () => {
    expect(statues.length).toBeGreaterThan(0);
    expect(new Set(statues.map((statue) => statue.name)).size).toBe(statues.length);
    for (const statue of statues) expect(statue.type, statue.name).toBe('Statue');
  });

  it('stores every scored feature as exact vocabulary values', () => {
    const problems = [];
    for (const statue of statues) {
      for (const category of Object.keys(SCORE_WEIGHTS)) {
        for (const [feature, values] of Object.entries(statue.features?.[category] || {})) {
          for (const value of values) {
            if (!map[category]?.[feature]?.includes(value)) problems.push(`${statue.name} ${category}>${feature}: "${value}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('is rankable: the sample human gets a spread of scores', () => {
    const ranked = getAnimalMatchScores(human, statues);
    expect(ranked).toHaveLength(statues.length);
    expect(ranked[0].percent).toBeGreaterThan(ranked.at(-1).percent);
    expect(ranked[0].percent).toBeLessThanOrEqual(100);
  });
});

describe('paintings_characterization.json (famous paintings)', () => {
  const paintings = read('public/paintings_characterization.json');

  it('has uniquely named paintings, each with a category', () => {
    expect(paintings.length).toBeGreaterThan(0);
    expect(new Set(paintings.map((painting) => painting.name)).size).toBe(paintings.length);
    for (const painting of paintings) expect(painting.type, painting.name).toBe('Painting');
  });

  it('stores every scored feature as exact vocabulary values', () => {
    const problems = [];
    for (const painting of paintings) {
      for (const category of Object.keys(SCORE_WEIGHTS)) {
        for (const [feature, values] of Object.entries(painting.features?.[category] || {})) {
          for (const value of values) {
            if (!map[category]?.[feature]?.includes(value)) problems.push(`${painting.name} ${category}>${feature}: "${value}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('is rankable: the sample human gets a spread of scores', () => {
    const ranked = getAnimalMatchScores(human, paintings);
    expect(ranked).toHaveLength(paintings.length);
    expect(ranked[0].percent).toBeGreaterThan(ranked.at(-1).percent);
    expect(ranked[0].percent).toBeLessThanOrEqual(100);
  });
});

describe('historic_figures_characterization.json (historic figures, died 1955 or earlier)', () => {
  const figures = read('public/historic_figures_characterization.json');

  it('has uniquely named figures, each with a category and death year', () => {
    expect(figures.length).toBeGreaterThan(0);
    expect(new Set(figures.map((figure) => figure.name)).size).toBe(figures.length);
    for (const figure of figures) {
      expect(figure.type, figure.name).toBe('Historic Figure');
      expect(Number.isInteger(figure.died), figure.name).toBe(true);
      expect(figure.died, figure.name).toBeLessThanOrEqual(1955);
    }
  });

  it('stores every scored feature as exact vocabulary values', () => {
    const problems = [];
    for (const figure of figures) {
      for (const category of Object.keys(SCORE_WEIGHTS)) {
        for (const [feature, values] of Object.entries(figure.features?.[category] || {})) {
          for (const value of values) {
            if (!map[category]?.[feature]?.includes(value)) problems.push(`${figure.name} ${category}>${feature}: "${value}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('is rankable: the sample human gets a spread of scores', () => {
    const ranked = getAnimalMatchScores(human, figures);
    expect(ranked).toHaveLength(figures.length);
    expect(ranked[0].percent).toBeGreaterThan(ranked.at(-1).percent);
    expect(ranked[0].percent).toBeLessThanOrEqual(100);
  });
});

describe.each([
  ['cartoons', 'public/cartoons_characterization.json'],
  ['statues', 'public/statues_characterization.json'],
  ['paintings', 'public/paintings_characterization.json'],
  ['historic_figures', 'public/historic_figures_characterization.json'],
])('%s photos and credits', (dir, file) => {
  const entries = read(file);
  const withPhoto = entries.filter((entry) => entry.photo);

  it('has some photos', () => {
    expect(withPhoto.length).toBeGreaterThan(0);
  });

  it('points every photo at an existing file in its own folder, used by one entry only', () => {
    const photos = withPhoto.map((entry) => entry.photo);
    expect(new Set(photos).size).toBe(photos.length);
    for (const entry of withPhoto) {
      expect(entry.photo.startsWith(`/${dir}/`), `${entry.name}: ${entry.photo}`).toBe(true);
      expect(existsSync(`public${entry.photo}`), `${entry.name}: ${entry.photo}`).toBe(true);
    }
  });

  it('gives every photo a Wikimedia Commons file credit, and no credit without a photo', () => {
    for (const entry of entries) {
      if (!entry.photo) {
        expect(entry.photo_credit, `${entry.name} has a credit but no photo`).toBeFalsy();
        continue;
      }
      expect(entry.photo_credit, entry.name).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/);
    }
  });
});

describe('humans_characterization.json (known people)', () => {
  const people = read('public/humans_characterization.json');

  it('has uniquely named people with photos and credits that exist', () => {
    expect(people.length).toBeGreaterThan(0);
    expect(new Set(people.map((person) => person.name)).size).toBe(people.length);
    for (const person of people) {
      expect(existsSync(`public${person.photo}`), person.photo).toBe(true);
      expect(person.photo_credit, person.name).toBeTruthy();
    }
  });

  it('stores every scored feature as exact vocabulary values', () => {
    const problems = [];
    for (const person of people) {
      for (const category of Object.keys(SCORE_WEIGHTS)) {
        for (const [feature, values] of Object.entries(person.features?.[category] || {})) {
          for (const value of values) {
            if (!map[category]?.[feature]?.includes(value)) problems.push(`${person.name} ${category}>${feature}: "${value}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('has broad coverage, unique /people/ photos, and a rankable score spread', () => {
    expect(people.length).toBeGreaterThanOrEqual(20);
    const photos = people.map((person) => person.photo);
    expect(new Set(photos).size).toBe(photos.length);
    for (const person of people) {
      expect(person.photo.startsWith('/people/'), `${person.name}: ${person.photo}`).toBe(true);
    }
    const ranked = getAnimalMatchScores(human, people);
    expect(ranked).toHaveLength(people.length);
    expect(ranked[0].name).toBe(human.name);
    expect(ranked[0].percent).toBeGreaterThan(ranked.at(-1).percent);
    expect(ranked[0].percent).toBeLessThanOrEqual(100);
  });
});
