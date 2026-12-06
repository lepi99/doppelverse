import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getDocs: vi.fn(),
    uploadBytes: vi.fn(async () => {}),
    getDownloadURL: vi.fn(async (storageRef) => `https://cdn/${storageRef.path}`),
    saveUserSuggestedMatch: vi.fn(async () => 'match-id'),
}));

vi.mock('firebase/firestore', () => ({
    collection: (db, name) => ({ name }),
    where: (field, op, value) => ({ field, value }),
    limit: (n) => ({ n }),
    query: (...parts) => ({ parts }),
    getDocs: mocks.getDocs,
}));
vi.mock('firebase/storage', () => ({
    ref: (storage, path) => ({ path }),
    uploadBytes: mocks.uploadBytes,
    getDownloadURL: mocks.getDownloadURL,
}));
vi.mock('./matchWrites.js', () => ({ saveUserSuggestedMatch: mocks.saveUserSuggestedMatch }));

import { seedCelebrityPairs } from './celebritySeed.js';

const pairs = [
    { first: { name: 'Ann', knownFor: 'A' }, second: { name: 'Bea', knownFor: 'B' }, description: 'Alike', tags: ['t'] },
    { first: { name: 'Cy', knownFor: 'C' }, second: { name: 'Di', knownFor: 'D' }, description: 'Also alike', tags: [] },
];
const credits = Object.fromEntries(['Ann', 'Bea', 'Cy', 'Di'].map((name) => [
    name, { slug: name.toLowerCase(), sourceUrl: `https://commons/${name}` },
]));
const fetchImpl = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x']) }));
const options = { db: {}, storage: {}, userId: 'u1', themeId: 'celebrity', pairs, credits, fetchImpl };

beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDocs.mockResolvedValue({ empty: true });
});

describe('seedCelebrityPairs', () => {
    it('uploads both photos and saves each new pair as the signed-in user', async () => {
        const result = await seedCelebrityPairs(options);

        expect(result).toEqual({ created: 2, skipped: 0 });
        expect(mocks.uploadBytes).toHaveBeenCalledTimes(8);
        const [first] = mocks.saveUserSuggestedMatch.mock.calls;
        const [, userId, authReady, firstPerson, secondPerson, candidateUrl, famousUrl, themeId, tags, description, thumbs] = first;
        expect(userId).toBe('u1');
        expect(authReady).toBe(true);
        expect(firstPerson).toMatchObject({ name: 'Ann', referenceUrl: 'https://commons/Ann' });
        expect(secondPerson.name).toBe('Bea');
        expect(famousUrl).toBe('https://cdn/matches/u1/seed-ann.jpg');
        expect(candidateUrl).toBe('https://cdn/matches/u1/seed-bea.jpg');
        expect(thumbs).toEqual({
            famous: 'https://cdn/matches/u1/seed-ann-thumb.jpg',
            candidate: 'https://cdn/matches/u1/seed-bea-thumb.jpg',
            famousStoragePath: 'matches/u1/seed-ann.jpg',
            famousThumbPath: 'matches/u1/seed-ann-thumb.jpg',
            candidateStoragePath: 'matches/u1/seed-bea.jpg',
            candidateThumbPath: 'matches/u1/seed-bea-thumb.jpg',
        });
        expect([themeId, tags, description]).toEqual(['celebrity', ['t'], 'Alike']);
    });

    it('skips pairs that already exist without uploading anything', async () => {
        mocks.getDocs.mockResolvedValueOnce({ empty: false }).mockResolvedValueOnce({ empty: true });
        const progress = [];

        const result = await seedCelebrityPairs({ ...options, onProgress: (line) => progress.push(line) });

        expect(result).toEqual({ created: 1, skipped: 1 });
        expect(mocks.saveUserSuggestedMatch).toHaveBeenCalledTimes(1);
        expect(progress[0]).toContain('Skipped');
    });

    it('requires a signed-in user and explains missing photos', async () => {
        await expect(seedCelebrityPairs({ ...options, userId: null })).rejects.toThrow('Sign in');
        const missing = vi.fn(async () => ({ ok: false, status: 404 }));
        await expect(seedCelebrityPairs({ ...options, fetchImpl: missing })).rejects.toThrow('fetch:celebrity-photos');
    });
});
