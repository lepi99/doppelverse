export const TAB_PATHS = Object.freeze({
    home: '/',
    explorer: '/browse',
    single: '/create',
    double: '/suggest',
    upload: '/admin/upload',
    visualize: '/admin/visualize',
    moderation: '/admin/moderation',
});

export const TAB_TITLES = Object.freeze({
    home: 'Doppelverse – Celebrity & thematic look-alike matches',
    explorer: 'Browse doppels | Doppelverse',
    single: 'Create your doppel | Doppelverse',
    double: 'Suggest a doppel | Doppelverse',
    upload: 'Upload | Doppelverse',
    visualize: 'Visualize DB | Doppelverse',
    moderation: 'Moderation | Doppelverse',
});

const PAIR_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const PATH_TO_TAB = Object.fromEntries(Object.entries(TAB_PATHS).map(([tab, path]) => [path, tab]));

export const isValidPairId = (id) => typeof id === 'string' && PAIR_ID_PATTERN.test(id);

/**
 * True for a plain primary-button click. Modified clicks (new tab/window, download)
 * should be left to the browser when an element is also a real link.
 */
export const isPlainLeftClick = (event) => Boolean(event)
    && (event.button === undefined || event.button === 0)
    && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export const tabPath = (tab) => TAB_PATHS[tab] || TAB_PATHS.home;

export const pairPath = (id) => `/pair/${encodeURIComponent(id)}`;

/**
 * Maps a URL pathname to the active tab and, for /pair/:id, the pair to show.
 * Unknown paths fall back to the home tab.
 */
export function parseLocation(pathname) {
    const path = ('/' + String(pathname || '').replace(/^\/+|\/+$/g, '')).replace(/\/{2,}/g, '/');

    const pairMatch = path.match(/^\/pair\/([^/]+)$/);
    if (pairMatch) {
        let id = pairMatch[1];
        try {
            id = decodeURIComponent(id);
        } catch {
            return { tab: 'home', pairId: null };
        }
        return { tab: 'home', pairId: isValidPairId(id) ? id : null };
    }

    return { tab: PATH_TO_TAB[path] || 'home', pairId: null };
}

export function pairTitle(match) {
    if (!match) return TAB_TITLES.home;
    const name = match.matchType === 'user_suggested'
        ? `${match.celebrityName} vs. ${match.candidateName || 'Candidate'}`
        : match.celebrityName;
    return `${name || 'Doppel'} | Doppelverse`;
}

const VALID_SORTS = new Set(['votes', 'timestamp']);

export function parseBrowseParams(search = '') {
    const params = new URLSearchParams(search || '');
    const theme = params.get('theme') || 'all';
    const rawSort = params.get('sort') || 'votes';
    return {
        theme,
        sort: VALID_SORTS.has(rawSort) ? rawSort : 'votes',
        q: params.get('q') || '',
        tag: params.get('tag') || '',
        mine: params.get('mine') === '1',
    };
}

export function buildBrowseUrl({ theme = 'all', sort = 'votes', q = '', tag = '', mine = false } = {}) {
    const params = new URLSearchParams();
    if (theme && theme !== 'all') params.set('theme', theme);
    if (sort && sort !== 'votes' && VALID_SORTS.has(sort)) params.set('sort', sort);
    if (q.trim()) params.set('q', q.trim());
    if (tag.trim()) params.set('tag', tag.trim());
    if (mine) params.set('mine', '1');
    const queryString = params.toString();
    return queryString ? `${TAB_PATHS.explorer}?${queryString}` : TAB_PATHS.explorer;
}
