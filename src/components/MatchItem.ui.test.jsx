import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    useFirebase: vi.fn(),
    handleVote: vi.fn(),
    getDoc: vi.fn(),
}));

vi.mock('../hooks/useFirebase.js', () => ({ useFirebase: mocks.useFirebase }));
vi.mock('../utils/firestoreUtils.js', () => ({ handleVote: mocks.handleVote }));
vi.mock('firebase/firestore', () => ({
    collection: vi.fn((_db, path) => ({ path })),
    doc: vi.fn((ref, id) => ({ path: `${ref.path}/${id}` })),
    getDoc: mocks.getDoc,
}));

import MatchItem from './MatchItem.jsx';

const match = {
    id: 'p1',
    celebrityName: 'Ada',
    candidateName: 'Grace',
    matchType: 'user_suggested',
    themeName: 'Celebrities',
    votes: 3,
    votedBy: [],
    analysis: 'Same smile.',
};

const noReaction = { exists: () => false };

beforeEach(() => {
    vi.clearAllMocks();
    mocks.useFirebase.mockReturnValue({ db: {}, userId: 'u1' });
    mocks.getDoc.mockResolvedValue(noReaction);
});

describe('MatchItem voting', () => {
    it('asks signed-out visitors to sign in and disables voting', () => {
        mocks.useFirebase.mockReturnValue({ db: {}, userId: null });
        render(<MatchItem match={match} />);
        expect(screen.getByRole('button', { name: 'Sign in to vote' })).toBeDisabled();
    });

    it('records a vote, shows the new total, and blocks a second vote', async () => {
        mocks.handleVote.mockResolvedValue({ success: true, newVotes: 4 });
        const user = userEvent.setup();
        render(<MatchItem match={match} />);

        await user.click(screen.getByRole('button', { name: /Doppel \(3\)/ }));

        expect(mocks.handleVote).toHaveBeenCalledWith({}, 'u1', 'p1');
        const voted = await screen.findByRole('button', { name: /Your Doppel \(4\)/ });
        expect(voted).toBeDisabled();
        expect(mocks.handleVote).toHaveBeenCalledTimes(1);
    });

    it('re-enables the button and explains the failure when the vote fails', async () => {
        mocks.handleVote.mockResolvedValue({ success: false, newVotes: null, errorCode: 'permission-denied' });
        const user = userEvent.setup();
        render(<MatchItem match={match} />);

        await user.click(screen.getByRole('button', { name: /Doppel \(3\)/ }));

        expect(await screen.findByText(/permission-denied/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Doppel \(3\)/ })).toBeEnabled();
    });

    it('shows an existing reaction from a previous session as already voted', async () => {
        mocks.getDoc.mockImplementation(async (ref) => ({ exists: () => ref.path === 'votes/pair_p1_u1_like' }));
        render(<MatchItem match={match} />);

        const button = await screen.findByRole('button', { name: /Your Like \(3\)/ });
        expect(button).toBeDisabled();
        expect(mocks.handleVote).not.toHaveBeenCalled();
    });

    it('treats a uid already in votedBy as voted without waiting for the reaction lookup', async () => {
        mocks.getDoc.mockReturnValue(new Promise(() => {}));
        render(<MatchItem match={{ ...match, votedBy: ['u1'] }} />);
        await waitFor(() => expect(screen.getByRole('button', { name: /Your Like \(3\)/ })).toBeDisabled());
    });
});

describe('MatchItem navigation', () => {
    it('opens the pair in-app on a plain click and keeps a real link', async () => {
        const onOpen = vi.fn();
        const user = userEvent.setup();
        render(<MatchItem match={match} onOpen={onOpen} />);

        const link = screen.getByRole('link', { name: /View & comment/ });
        expect(link).toHaveAttribute('href', '/pair/p1');
        await user.click(link);
        expect(onOpen).toHaveBeenCalledWith(match);
    });
});
