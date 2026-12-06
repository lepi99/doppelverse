import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
    onSnapshot: vi.fn(),
    query: vi.fn((...args) => ({ args })),
    orderBy: vi.fn((field, dir) => ({ type: 'orderBy', field, dir })),
    limit: vi.fn((count) => ({ type: 'limit', count })),
    fetchCommentCounts: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
    onSnapshot: mocks.onSnapshot,
    query: mocks.query,
    orderBy: mocks.orderBy,
    limit: mocks.limit,
}));
vi.mock('../utils/firestoreUtils.js', () => ({
    getCollectionRef: vi.fn(() => 'matches-col'),
}));
vi.mock('../utils/matchQueries.js', () => ({
    fetchCommentCounts: mocks.fetchCommentCounts,
}));
vi.mock('../components/MatchItem.jsx', () => ({
    default: ({ match }) => <div data-testid={`match-${match.id}`}>{match.celebrityName}</div>,
}));

import HomeTab, { RECENT_FETCH_LIMIT, RECENT_LIMIT, TOP_FETCH_LIMIT, TOP_LIMIT } from './HomeTab.jsx';

const makeMatch = (id, votes, overrides = {}) => ({
    id,
    celebrityName: `Match ${id}`,
    votes,
    ...overrides,
});

const makeSnapshot = (items) => ({
    forEach: (cb) => items.forEach((item) => cb({ data: () => item })),
});

beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchCommentCounts.mockResolvedValue({});
});

describe('HomeTab', () => {
    it('over-fetches and keeps full Top 10 and 5 New lists when hidden matches exist', async () => {
        const topItems = [
            makeMatch('hidden-1', 100, { moderation: { status: 'removed' } }),
            makeMatch('hidden-2', 99, { moderation: { status: 'hidden' } }),
            ...Array.from({ length: 12 }, (_, idx) => makeMatch(`top-${idx + 1}`, 50 - idx)),
        ];
        const recentItems = [
            makeMatch('hidden-r1', 1, { moderation: { status: 'rejected' } }),
            ...Array.from({ length: 7 }, (_, idx) => makeMatch(`rec-${idx + 1}`, 2)),
        ];

        mocks.onSnapshot.mockImplementation((q, onNext) => {
            const orderArg = q.args.find((arg) => arg?.type === 'orderBy');
            onNext(makeSnapshot(orderArg?.field === 'votes' ? topItems : recentItems));
            return vi.fn();
        });

        render(<HomeTab db={{ name: 'db' }} onOpenPair={vi.fn()} />);

        expect(mocks.limit).toHaveBeenCalledWith(TOP_FETCH_LIMIT);
        expect(mocks.limit).toHaveBeenCalledWith(RECENT_FETCH_LIMIT);
        expect(await screen.findByText(`Top ${TOP_LIMIT}`)).toBeInTheDocument();
        expect(screen.getByText(`${RECENT_LIMIT} New`)).toBeInTheDocument();
        expect(screen.queryByTestId('match-hidden-1')).not.toBeInTheDocument();
        expect(screen.queryByTestId('match-hidden-r1')).not.toBeInTheDocument();
        expect(screen.getByTestId('match-top-10')).toBeInTheDocument();
        expect(screen.queryByTestId('match-top-11')).not.toBeInTheDocument();
        expect(screen.getByTestId('match-rec-5')).toBeInTheDocument();
        expect(screen.queryByTestId('match-rec-6')).not.toBeInTheDocument();
    });

    it('shows an empty message instead of staying stuck on loading when there are no recent matches', async () => {
        mocks.onSnapshot.mockImplementation((_q, onNext) => {
            onNext(makeSnapshot([]));
            return vi.fn();
        });

        render(<HomeTab db={{ name: 'db' }} onOpenPair={vi.fn()} />);

        expect(await screen.findByText(/No doppels voted on yet!/i)).toBeInTheDocument();
        expect(screen.getByText(/No recently added doppels yet!/i)).toBeInTheDocument();
        expect(screen.queryByText(/Loading recent matches/i)).not.toBeInTheDocument();
    });

    it('renders exactly one h1 heading', () => {
        mocks.onSnapshot.mockImplementation(() => vi.fn());
        const { container } = render(<HomeTab db={{ name: 'db' }} onOpenPair={vi.fn()} />);
        expect(within(container).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    });
});
