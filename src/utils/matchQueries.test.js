import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getDocs: vi.fn(),
    getCountFromServer: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
    collection: vi.fn((_db, path) => ({ type: 'collection', path })),
    where: vi.fn((field, op, value) => ({ type: 'where', field, op, value })),
    orderBy: vi.fn((field, dir) => ({ type: 'orderBy', field, dir })),
    startAfter: vi.fn((cursor) => ({ type: 'startAfter', cursor })),
    limit: vi.fn((n) => ({ type: 'limit', n })),
    query: vi.fn((ref, ...constraints) => ({ ref, constraints })),
    getDocs: mocks.getDocs,
    getCountFromServer: mocks.getCountFromServer,
}));

vi.mock('./firestoreUtils.js', () => ({
    getCollectionRef: vi.fn(() => ({ type: 'collection', path: 'matches' })),
}));

import { query } from 'firebase/firestore';
import { fetchCharactersPage, fetchCommentCounts, fetchMatchesPage, fetchRecentMatches } from './matchQueries.js';

const docsOf = (count) => ({
    docs: Array.from({ length: count }, (_, index) => ({ id: `d${index}`, data: () => ({ id: `d${index}` }) })),
});

beforeEach(() => vi.clearAllMocks());

describe('fetchMatchesPage', () => {
    it('requests one extra document and reports whether more pages exist', async () => {
        mocks.getDocs.mockResolvedValue(docsOf(4));
        const result = await fetchMatchesPage({}, { pageSize: 3 });
        const constraints = query.mock.calls[0].slice(1);
        expect(constraints.at(-1)).toEqual({ type: 'limit', n: 4 });
        expect(result.matches).toHaveLength(3);
        expect(result.hasMore).toBe(true);
        expect(result.cursor.id).toBe('d2');
    });

    it('reports the last page', async () => {
        mocks.getDocs.mockResolvedValue(docsOf(2));
        const result = await fetchMatchesPage({}, { pageSize: 3 });
        expect(result.hasMore).toBe(false);
        expect(result.matches).toHaveLength(2);
    });

    it('drops moderated matches but still pages from the last fetched document', async () => {
        mocks.getDocs.mockResolvedValue({
            docs: [
                { id: 'a', data: () => ({ id: 'a', moderation: { status: 'removed' } }) },
                { id: 'b', data: () => ({ id: 'b', moderation: { status: 'pending' } }) },
                { id: 'c', data: () => ({ id: 'c' }) },
            ],
        });
        const result = await fetchMatchesPage({}, { pageSize: 2 });
        expect(result.matches.map(match => match.id)).toEqual(['b']);
        expect(result.hasMore).toBe(true);
        expect(result.cursor.id).toBe('b');
    });

    it('applies theme filter, sort order, and cursor', async () => {
        mocks.getDocs.mockResolvedValue(docsOf(0));
        const cursor = { id: 'last' };
        const result = await fetchMatchesPage({}, { themeId: 'cartoon', sortBy: 'timestamp', cursor, pageSize: 5 });
        const { query } = await import('firebase/firestore');
        const constraints = query.mock.calls[0].slice(1);
        expect(constraints).toEqual([
            { type: 'where', field: 'themeId', op: '==', value: 'cartoon' },
            { type: 'orderBy', field: 'timestamp', dir: 'desc' },
            { type: 'startAfter', cursor },
            { type: 'limit', n: 6 },
        ]);
        expect(result.cursor).toBe(cursor);
        expect(result.matches).toEqual([]);
    });

    it('rejects unsupported sort fields', async () => {
        await expect(fetchMatchesPage({}, { sortBy: 'creatorId' })).rejects.toThrow('Unsupported sort field');
    });
});

describe('fetchRecentMatches', () => {
    it('reads the newest documents once with a bounded query', async () => {
        mocks.getDocs.mockResolvedValue(docsOf(2));
        const result = await fetchRecentMatches({}, 50);
        expect(query.mock.calls[0].slice(1)).toEqual([
            { type: 'orderBy', field: 'timestamp', dir: 'desc' },
            { type: 'limit', n: 50 },
        ]);
        expect(result).toEqual([{ id: 'd0' }, { id: 'd1' }]);
    });
});

describe('fetchCharactersPage', () => {
    it('orders by name, pages with a cursor, and reports more pages', async () => {
        mocks.getDocs.mockResolvedValue(docsOf(4));
        const cursor = { id: 'prev' };
        const result = await fetchCharactersPage({}, { cursor, pageSize: 3 });
        expect(query.mock.calls[0][0]).toEqual({ type: 'collection', path: 'characters' });
        expect(query.mock.calls[0].slice(1)).toEqual([
            { type: 'orderBy', field: 'name', dir: undefined },
            { type: 'startAfter', cursor },
            { type: 'limit', n: 4 },
        ]);
        expect(result.characters.map(item => item.id)).toEqual(['d0', 'd1', 'd2']);
        expect(result.cursor.id).toBe('d2');
        expect(result.hasMore).toBe(true);
    });

    it('keeps the previous cursor when the page is empty', async () => {
        mocks.getDocs.mockResolvedValue(docsOf(0));
        const cursor = { id: 'last' };
        const result = await fetchCharactersPage({}, { cursor });
        expect(result).toEqual({ characters: [], cursor, hasMore: false });
    });
});

describe('fetchCommentCounts', () => {
    it('counts per unique pair id with aggregation queries', async () => {
        mocks.getCountFromServer.mockImplementation(async (q) => {
            const targetId = q.constraints.find(c => c.field === 'targetId').value;
            return { data: () => ({ count: targetId === 'a' ? 3 : 0 }) };
        });
        const counts = await fetchCommentCounts({}, ['a', 'b', 'a', undefined]);
        expect(counts).toEqual({ a: 3, b: 0 });
        expect(mocks.getCountFromServer).toHaveBeenCalledTimes(2);
    });

    it('returns an empty object without querying when there are no ids', async () => {
        expect(await fetchCommentCounts({}, [])).toEqual({});
        expect(mocks.getCountFromServer).not.toHaveBeenCalled();
    });
});
