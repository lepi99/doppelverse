import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    fetchMatchesPage: vi.fn(),
    fetchUserMatches: vi.fn(),
}));

vi.mock('../utils/matchQueries.js', () => ({
    fetchMatchesPage: mocks.fetchMatchesPage,
    fetchUserMatches: mocks.fetchUserMatches,
}));
vi.mock('../hooks/useFirebase.js', () => ({
    useFirebase: () => ({ db: { name: 'db' }, userId: 'u1', userReactions: {}, recordReaction: vi.fn() }),
}));

import BrowseDoublesTab from './BrowseDoublesTab.jsx';

const sampleMatches = [
    {
        id: 'm1',
        matchType: 'user_suggested',
        celebrityName: 'Zooey Deschanel',
        candidateName: 'Katy Perry',
        themeId: 'celebrity',
        themeName: 'Global Celebrity or Icon',
        analysis: 'Same bangs and blue eyes.',
        customTags: ['singer', 'bangs'],
        votes: 10,
        creatorId: 'u2',
    },
    {
        id: 'm2',
        matchType: 'user_suggested',
        celebrityName: 'Will Ferrell',
        candidateName: 'Chad Smith',
        themeId: 'celebrity',
        themeName: 'Global Celebrity or Icon',
        analysis: 'Famous drum-off look-alikes.',
        customTags: ['drummer', 'comedy'],
        votes: 5,
        creatorId: 'u1',
    },
];

beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/browse');
    mocks.fetchMatchesPage.mockResolvedValue({ matches: sampleMatches, cursor: null, hasMore: false });
    mocks.fetchUserMatches.mockResolvedValue([sampleMatches[1]]);
});

describe('BrowseDoublesTab', () => {
    it('filters matches by search query and clickable tags, syncing filters to the URL', async () => {
        const user = userEvent.setup();
        render(<BrowseDoublesTab db={{ name: 'db' }} userId="u1" onOpenPair={vi.fn()} />);

        expect(await screen.findByText('Zooey Deschanel vs. Katy Perry')).toBeInTheDocument();
        expect(screen.getByText('Will Ferrell vs. Chad Smith')).toBeInTheDocument();

        // Click a tag chip to filter
        await user.click(screen.getByRole('button', { name: 'drummer' }));
        expect(screen.queryByText('Zooey Deschanel vs. Katy Perry')).not.toBeInTheDocument();
        expect(screen.getByText('Will Ferrell vs. Chad Smith')).toBeInTheDocument();
        expect(window.location.search).toContain('tag=drummer');

        // Clear filters and search by name
        await user.click(screen.getByRole('button', { name: 'Clear filters' }));
        await user.type(screen.getByLabelText('Search doppels'), 'Katy');
        expect(screen.getByText('Zooey Deschanel vs. Katy Perry')).toBeInTheDocument();
        expect(screen.queryByText('Will Ferrell vs. Chad Smith')).not.toBeInTheDocument();
        expect(window.location.search).toContain('q=Katy');
    });

    it('fetches only the signed-in user matches when My Doppels is toggled', async () => {
        const user = userEvent.setup();
        render(<BrowseDoublesTab db={{ name: 'db' }} userId="u1" onOpenPair={vi.fn()} />);

        await screen.findByText('Zooey Deschanel vs. Katy Perry');
        await user.click(screen.getByRole('button', { name: 'My Doppels' }));

        expect(mocks.fetchUserMatches).toHaveBeenCalledWith({ name: 'db' }, 'u1', { sortBy: 'votes' });
        expect(await screen.findByText('Will Ferrell vs. Chad Smith')).toBeInTheDocument();
        expect(screen.queryByText('Zooey Deschanel vs. Katy Perry')).not.toBeInTheDocument();
    });
});
