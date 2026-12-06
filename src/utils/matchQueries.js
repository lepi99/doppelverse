import { collection, getCountFromServer, getDocs, limit, orderBy, query, startAfter, where } from 'firebase/firestore';
import { getCollectionRef } from './firestoreUtils.js';
import { withoutHiddenMatches } from './moderation.js';

export const PAGE_SIZE = 24;
export const CHARACTERS_PAGE_SIZE = 48;
export const RECENT_MATCHES_LIMIT = 300;
const SORT_FIELDS = new Set(['votes', 'timestamp']);

/**
 * Fetches one page of matches with a one-off query and a document cursor, so loading
 * more never re-reads earlier pages.
 * @returns {Promise<{matches: object[], cursor: object | null, hasMore: boolean}>}
 */
export async function fetchMatchesPage(db, { themeId = 'all', sortBy = 'votes', cursor = null, pageSize = PAGE_SIZE } = {}) {
    if (!SORT_FIELDS.has(sortBy)) throw new Error(`Unsupported sort field: ${sortBy}`);

    // Needs the (themeId, votes|timestamp) composite indexes in firestore.indexes.json.
    const constraints = [];
    if (themeId !== 'all') constraints.push(where('themeId', '==', themeId));
    constraints.push(orderBy(sortBy, 'desc'));
    if (cursor) constraints.push(startAfter(cursor));
    // Ask for one extra document to know whether another page exists.
    constraints.push(limit(pageSize + 1));

    const snapshot = await getDocs(query(getCollectionRef(db), ...constraints));
    const page = snapshot.docs.slice(0, pageSize);
    return {
        matches: withoutHiddenMatches(page.map(item => item.data())),
        cursor: page.length ? page[page.length - 1] : cursor,
        hasMore: snapshot.docs.length > pageSize,
    };
}

/**
 * One-off read of the newest matches, used to build name suggestions. Unlike a live
 * listener it does not keep re-reading documents as they change.
 * @returns {Promise<object[]>}
 */
export async function fetchRecentMatches(db, maxCount = RECENT_MATCHES_LIMIT) {
    const snapshot = await getDocs(query(getCollectionRef(db), orderBy('timestamp', 'desc'), limit(maxCount)));
    return withoutHiddenMatches(snapshot.docs.map(item => item.data()));
}

/**
 * Fetches matches created by a specific user (single-field equality query; no composite index needed).
 */
export async function fetchUserMatches(db, userId, { sortBy = 'timestamp', maxCount = 100 } = {}) {
    if (!db || !userId) return [];
    const snapshot = await getDocs(query(
        getCollectionRef(db),
        where('creatorId', '==', userId),
        limit(maxCount)
    ));
    const matches = withoutHiddenMatches(snapshot.docs.map(item => item.data()));
    return matches.sort((a, b) => (
        sortBy === 'votes'
            ? Number(b.votes || 0) - Number(a.votes || 0)
            : Number(b.timestamp || 0) - Number(a.timestamp || 0)
    ));
}

/**
 * Fetches one page of characters ordered by name with a document cursor.
 * @returns {Promise<{characters: object[], cursor: object | null, hasMore: boolean}>}
 */
export async function fetchCharactersPage(db, { cursor = null, pageSize = CHARACTERS_PAGE_SIZE } = {}) {
    const constraints = [orderBy('name')];
    if (cursor) constraints.push(startAfter(cursor));
    constraints.push(limit(pageSize + 1));

    const snapshot = await getDocs(query(collection(db, 'characters'), ...constraints));
    const page = snapshot.docs.slice(0, pageSize);
    return {
        characters: page.map(item => ({ id: item.id, ...item.data() })),
        cursor: page.length ? page[page.length - 1] : cursor,
        hasMore: snapshot.docs.length > pageSize,
    };
}

/**
 * Counts comments for specific pairs using server-side aggregation, instead of
 * downloading every comment.
 * @returns {Promise<Record<string, number>>}
 */
export async function fetchCommentCounts(db, pairIds) {
    const ids = [...new Set(pairIds.filter(Boolean))];
    const counts = await Promise.all(ids.map(async (id) => {
        const snapshot = await getCountFromServer(query(
            collection(db, 'comments'),
            where('targetType', '==', 'pair'),
            where('targetId', '==', id)
        ));
        return [id, snapshot.data().count];
    }));
    return Object.fromEntries(counts);
}
