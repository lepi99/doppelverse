import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../src/utils/themes.js';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { themeId, pairs } = read('scripts/celebrity-pairs.json');
const credits = read('scripts/celebrity-photo-credits.json');
const people = pairs.flatMap((pair) => [pair.first, pair.second]);

describe('celebrity pairs seed data', () => {
  it('uses a real category and describes every pair', () => {
    expect(THEMES[themeId]).toBeDefined();
    expect(pairs.length).toBeGreaterThan(0);
    for (const pair of pairs) {
      expect(pair.first.name).not.toBe(pair.second.name);
      expect(pair.description.trim().length).toBeGreaterThan(0);
    }
  });

  it('lists each person once', () => {
    const names = people.map((person) => person.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has a downloaded photo, thumbnail and free-license credit for every person', () => {
    for (const person of people) {
      const credit = credits[person.name];
      expect(credit, person.name).toBeDefined();
      expect(credit.license, person.name).toMatch(/^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i);
      expect(credit.author, person.name).toBeTruthy();
      expect(existsSync(`public/celebrity-photos/${credit.slug}.jpg`), person.name).toBe(true);
      expect(existsSync(`public/celebrity-photos/${credit.slug}-thumb.jpg`), person.name).toBe(true);
    }
  });
});
