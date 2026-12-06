import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    onSnapshot: vi.fn(),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),
    handleVote: vi.fn(),
    handleRemoveVote: vi.fn(),
    deleteUserMatch: vi.fn(),
    recordReaction: vi.fn(),
}));

vi.mock('../firebaseConfig.js', () => ({ storage: { name: 'storage' } }));
vi.mock('firebase/firestore', () => ({
    collection: vi.fn((_db, name) => ({ name })),
    doc: vi.fn((ref, id) => ({ path: `${ref.name || ref.path}/${id || 'new-id'}`, id: id || 'new-id' })),
    getDoc: vi.fn(),
    limit: vi.fn(),
    onSnapshot: mocks.onSnapshot,
    query: vi.fn(),
    serverTimestamp: vi.fn(() => 'TS'),
    setDoc: mocks.setDoc,
    updateDoc: mocks.updateDoc,
    deleteDoc: mocks.deleteDoc,
    where: vi.fn(),
}));
vi.mock('../utils/firestoreUtils.js', () => ({
    getNormalizedCollectionRef: vi.fn((_db, name) => ({ name })),
    handleVote: mocks.handleVote,
    handleRemoveVote: mocks.handleRemoveVote,
    deleteUserMatch: mocks.deleteUserMatch,
}));
vi.mock('../hooks/useFirebase.js', () => ({
    useFirebase: () => ({
        user: { uid: 'u1', displayName: 'Ada' },
        userId: 'u1',
        userReactions: { m1: 'up' },
        reactionsLoaded: true,
        recordReaction: mocks.recordReaction,
    }),
}));

import PairDetailDialog from './PairDetailDialog.jsx';

const baseMatch = {
    id: 'm1',
    matchType: 'user_suggested',
    celebrityName: 'Ada Lovelace',
    candidateName: 'Grace Hopper',
    themeName: 'Celebrities',
    analysis: 'Uncanny resemblance.',
    customTags: ['pioneer'],
    votes: 3,
    voteCounts: { like: 1, up: 2, down: 0 },
    creatorId: 'u1',
};

beforeEach(() => {
    vi.clearAllMocks();
    mocks.onSnapshot.mockImplementation((_q, onNext) => {
        onNext({
            docs: [
                {
                    id: 'c1',
                    data: () => ({
                        targetType: 'pair',
                        targetId: 'm1',
                        authorName: 'Ada',
                        body: 'Original comment',
                        createdBy: 'u1',
                    }),
                },
            ],
        });
        return vi.fn();
    });
    mocks.handleRemoveVote.mockResolvedValue({ success: true, newVotes: 2, voteCounts: { like: 1, up: 1, down: 0 } });
    mocks.updateDoc.mockResolvedValue();
    mocks.deleteDoc.mockResolvedValue();
    mocks.deleteUserMatch.mockResolvedValue();
});

describe('PairDetailDialog', () => {
    it('allows unvoting the active reaction and shows reaction breakdown', async () => {
        const user = userEvent.setup();
        render(<PairDetailDialog match={baseMatch} open onClose={vi.fn()} db={{ name: 'db' }} userId="u1" />);

        expect(screen.getByText(/3 votes \(👍 1 · ✨ 2\)/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Doppel ✓/ }));

        expect(mocks.handleRemoveVote).toHaveBeenCalledWith({ name: 'db' }, 'u1', 'm1');
        expect(mocks.recordReaction).toHaveBeenCalledWith('m1', null);
        expect(await screen.findByText(/2 votes \(👍 1 · ✨ 1\)/)).toBeInTheDocument();
    });

    it('lets comment authors edit and delete their own comments', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const user = userEvent.setup();
        render(<PairDetailDialog match={baseMatch} open onClose={vi.fn()} db={{ name: 'db' }} userId="u1" />);

        expect(screen.getByText('Ada')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Edit' }));
        const input = screen.getByLabelText('Edit comment');
        await user.clear(input);
        await user.type(input, 'Updated comment');
        await user.click(screen.getByRole('button', { name: 'Save' }));

        expect(mocks.updateDoc).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'c1' }),
            expect.objectContaining({ body: 'Updated comment', updatedBy: 'u1' }),
        );

        await user.click(screen.getByRole('button', { name: 'Delete' }));
        expect(confirm).toHaveBeenCalled();
        expect(mocks.deleteDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }));
        confirm.mockRestore();
    });

    it('lets the creator delete their own doppel', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const onDeleted = vi.fn();
        const user = userEvent.setup();
        mocks.onSnapshot.mockImplementation((_q, onNext) => {
            onNext({ docs: [] });
            return vi.fn();
        });

        render(
            <PairDetailDialog
                match={baseMatch}
                open
                onClose={vi.fn()}
                onDeleted={onDeleted}
                db={{ name: 'db' }}
                userId="u1"
            />,
        );

        await user.click(screen.getByRole('button', { name: 'Delete doppel' }));
        expect(mocks.deleteUserMatch).toHaveBeenCalledWith({ name: 'db' }, { name: 'storage' }, 'u1', baseMatch);
        expect(onDeleted).toHaveBeenCalledWith('m1');
        confirm.mockRestore();
    });
});
