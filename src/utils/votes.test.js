import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    collection: vi.fn((_db, name) => ({ name })),
    where: vi.fn((field, op, value) => ({ type: 'where', field, op, value })),
    limit: vi.fn((count) => ({ type: 'limit', count })),
    query: vi.fn((...args) => ({ args })),
    getDocs: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
    collection: mocks.collection,
    doc: vi.fn(),
    getDocs: mocks.getDocs,
    limit: mocks.limit,
    query: mocks.query,
    runTransaction: vi.fn(),
    serverTimestamp: vi.fn(),
    where: mocks.where,
}));

import { USER_REACTIONS_LIMIT, fetchUserReactions } from './votes.js';

beforeEach(() => {
    vi.clearAllMocks();
});

describe('fetchUserReactions', () => {
    it('returns an empty map without querying when signed out', async () => {
        expect(await fetchUserReactions({ name: 'db' }, null)).toEqual({});
        expect(mocks.getDocs).not.toHaveBeenCalled();
    });

    it('loads all user votes in one query and prefers up over like per target', async () => {
        mocks.getDocs.mockResolvedValue({
            docs: [
                { data: () => ({ targetId: 'p1', type: 'like' }) },
                { data: () => ({ targetId: 'p1', type: 'up' }) },
                { data: () => ({ targetId: 'p2', type: 'like' }) },
                { data: () => ({ targetId: 'p3', type: 'down' }) },
            ],
        });

        const reactions = await fetchUserReactions({ name: 'db' }, 'u1');

        expect(mocks.collection).toHaveBeenCalledWith({ name: 'db' }, 'votes');
        expect(mocks.where).toHaveBeenCalledWith('userId', '==', 'u1');
        expect(mocks.limit).toHaveBeenCalledWith(USER_REACTIONS_LIMIT);
        expect(mocks.getDocs).toHaveBeenCalledTimes(1);
        expect(reactions).toEqual({ p1: 'up', p2: 'like' });
    });
});
