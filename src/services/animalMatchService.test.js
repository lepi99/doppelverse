import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    describeFace: vi.fn(),
    httpsCallable: vi.fn(),
    resizeImage: vi.fn(async (file) => file),
    fileToGenerativePart: vi.fn(async () => ({ inlineData: { data: 'BASE64', mimeType: 'image/jpeg' } })),
}));

vi.mock('firebase/functions', () => ({
    httpsCallable: mocks.httpsCallable.mockImplementation(() => mocks.describeFace),
}));
vi.mock('../utils/imageUtils.js', () => ({
    AI_IMAGE_MAX_DIMENSION: 1024,
    resizeImage: mocks.resizeImage,
}));
vi.mock('../utils/apiUtils.js', () => ({ fileToGenerativePart: mocks.fileToGenerativePart }));

import {
    findAnimalMatches,
    findPeopleMatches,
    loadAnimals,
    loadPeople,
    resetAnimalsCache,
    topAnimalMatches,
} from './animalMatchService.js';

const animals = [
    { name: 'Greyhound', type: 'Dog Breed', features: { 'Face/Head Shape': { Shape: ['Long'] }, Eyes: { Size: ['Large'] } } },
    { name: 'Pug', type: 'Dog Breed', features: { 'Face/Head Shape': { Shape: ['Round'] }, Eyes: { Size: ['Large'] } } },
    { name: 'Collie', type: 'Dog Breed', features: { 'Face/Head Shape': { Shape: ['Long'] }, Eyes: { Size: ['Small'] } } },
];
const profile = { 'Face/Head Shape': { Shape: ['Long'] }, Eyes: { Size: ['Large'] } };

beforeEach(() => {
    vi.clearAllMocks();
    resetAnimalsCache();
    mocks.httpsCallable.mockImplementation(() => mocks.describeFace);
});

describe('topAnimalMatches', () => {
    it('ranks animals for a profile and limits the list', () => {
        const matches = topAnimalMatches(profile, animals, 2);
        expect(matches.map(match => match.name)).toEqual(['Greyhound', 'Collie']);
        expect(matches[0].percent).toBe(100);
    });
});

describe('loadAnimals', () => {
    const okResponse = () => Promise.resolve({ ok: true, json: async () => animals });

    it('fetches once and reuses the result', async () => {
        const fetchImpl = vi.fn(okResponse);
        expect(await loadAnimals(fetchImpl)).toEqual(animals);
        expect(await loadAnimals(fetchImpl)).toEqual(animals);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl).toHaveBeenCalledWith('/characterization.json');
    });

    it('retries after a failure instead of caching it', async () => {
        const fetchImpl = vi.fn()
            .mockResolvedValueOnce({ ok: false, status: 503 })
            .mockImplementationOnce(okResponse);
        await expect(loadAnimals(fetchImpl)).rejects.toThrow('503');
        expect(await loadAnimals(fetchImpl)).toEqual(animals);
    });
});

describe('findAnimalMatches', () => {
    it('sends the resized photo to describeFace and scores the returned profile', async () => {
        mocks.describeFace.mockResolvedValue({ data: { profile } });
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: async () => animals })));
        const file = new File(['x'], 'me.jpg', { type: 'image/jpeg' });

        const result = await findAnimalMatches({ fake: 'functions' }, file);

        expect(mocks.resizeImage).toHaveBeenCalledWith(file, { maxDimension: 1024 });
        expect(mocks.httpsCallable).toHaveBeenCalledWith({ fake: 'functions' }, 'describeFace');
        expect(mocks.describeFace).toHaveBeenCalledWith({ imageBase64: 'BASE64', mimeType: 'image/jpeg' });
        expect(result.profile).toEqual(profile);
        expect(result.matches[0].name).toBe('Greyhound');
        vi.unstubAllGlobals();
    });

    it('surfaces Cloud Function errors unchanged', async () => {
        const failure = Object.assign(new Error('We could not find a clear face.'), { code: 'functions/failed-precondition' });
        mocks.describeFace.mockRejectedValue(failure);
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: async () => animals })));
        await expect(findAnimalMatches({}, new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).rejects.toBe(failure);
        vi.unstubAllGlobals();
    });
});

describe('known people', () => {
    const people = [
        { name: 'Ada', type: 'Human', features: { 'Face/Head Shape': { Shape: ['Round'] } } },
        { name: 'Bob', type: 'Human', features: { 'Face/Head Shape': { Shape: ['Long'] }, Eyes: { Size: ['Large'] } } },
    ];

    it('loads people from their own file, separately cached from animals', async () => {
        const fetchImpl = vi.fn(() => Promise.resolve({ ok: true, json: async () => people }));
        expect(await loadPeople(fetchImpl)).toEqual(people);
        expect(await loadPeople(fetchImpl)).toEqual(people);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl).toHaveBeenCalledWith('/humans_characterization.json');
    });

    it('scores the described face against the people, not the animals', async () => {
        mocks.describeFace.mockResolvedValue({ data: { profile } });
        vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
            ok: true,
            json: async () => (url === '/humans_characterization.json' ? people : animals),
        })));

        const result = await findPeopleMatches({}, new File(['x'], 'me.jpg', { type: 'image/jpeg' }));

        expect(result.matches.map(match => match.name)).toEqual(['Bob', 'Ada']);
        expect(result.matches[0].percent).toBe(100);
        vi.unstubAllGlobals();
    });

    it('reuses a cached face profile across local modes for the same photo and retries after failure', async () => {
        mocks.describeFace
            .mockRejectedValueOnce(new Error('temporary outage'))
            .mockResolvedValue({ data: { profile } });
        vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
            ok: true,
            json: async () => (url === '/humans_characterization.json' ? people : animals),
        })));
        const file = new File(['same-photo'], 'me.jpg', { type: 'image/jpeg' });
        const otherFile = new File(['other-photo'], 'friend.jpg', { type: 'image/jpeg' });

        // First call fails and must not poison the cache.
        await expect(findAnimalMatches({}, file)).rejects.toThrow('temporary outage');

        // Next call succeeds and is reused by findPeopleMatches for the same File instance.
        const animalRes = await findAnimalMatches({}, file);
        const peopleRes = await findPeopleMatches({}, file);
        expect(animalRes.matches[0].name).toBe('Greyhound');
        expect(peopleRes.matches[0].name).toBe('Bob');
        expect(mocks.describeFace).toHaveBeenCalledTimes(2); // 1 failed + 1 cached success

        // A new File instance triggers a fresh describeFace call.
        await findAnimalMatches({}, otherFile);
        expect(mocks.describeFace).toHaveBeenCalledTimes(3);
        vi.unstubAllGlobals();
    });
});
