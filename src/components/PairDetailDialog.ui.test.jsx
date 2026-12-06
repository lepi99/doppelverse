import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

    it('lets comment authors edit and delete their own comments via ConfirmDialog', async () => {
        const user = userEvent.setup();
        render(<PairDetailDialog match={baseMatch} open onClose={vi.fn()} db={{ name: 'db' }} userId="u1" />);

        expect(screen.getByText('Ada')).toBeInTheDocument();
        expect(screen.getByText('0 / 2000')).toBeInTheDocument();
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
        const confirmHeading = await screen.findByText('Delete comment?');
        const confirmModal = confirmHeading.closest('[role="dialog"]');
        await user.click(within(confirmModal).getByRole('button', { name: 'Cancel' }));
        expect(mocks.deleteDoc).not.toHaveBeenCalled();

        await user.click(await screen.findByRole('button', { name: 'Delete' }));
        const confirmHeading2 = await screen.findByText('Delete comment?');
        const confirmModal2 = confirmHeading2.closest('[role="dialog"]');
        await user.click(within(confirmModal2).getByRole('button', { name: 'Delete comment' }));
        expect(mocks.deleteDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }));
    });

    it('lets the creator delete their own doppel after confirmation', async () => {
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
        const confirmHeading = await screen.findByText('Delete doppel?');
        const confirmModal = confirmHeading.closest('[role="dialog"]');
        await user.click(within(confirmModal).getByRole('button', { name: 'Delete doppel' }));
        expect(mocks.deleteUserMatch).toHaveBeenCalledWith({ name: 'db' }, { name: 'storage' }, 'u1', baseMatch);
        expect(onDeleted).toHaveBeenCalledWith('m1');
    });

    it('renders a centered single-photo layout for AI-generated matches and shows (edited) on edited comments', () => {
        mocks.onSnapshot.mockImplementation((_q, onNext) => {
            onNext({
                docs: [
                    {
                        id: 'c2',
                        data: () => ({
                            targetType: 'pair',
                            targetId: 'ai-1',
                            authorName: 'Ada',
                            body: 'Edited body',
                            createdBy: 'u1',
                            createdAt: { toMillis: () => 1000, toDate: () => new Date(1000) },
                            updatedAt: { toMillis: () => 5000, toDate: () => new Date(5000) },
                        }),
                    },
                ],
            });
            return vi.fn();
        });

        render(
            <PairDetailDialog
                match={{
                    id: 'ai-1',
                    matchType: 'ai_generated',
                    celebrityName: 'Albert Einstein',
                    themeName: 'Global Celebrity or Icon',
                    userImageUrl: 'https://example.com/me.jpg',
                    analysis: 'Remarkable resemblance.',
                    votes: 1,
                }}
                open
                onClose={vi.fn()}
                db={{ name: 'db' }}
                userId="u1"
            />,
        );

        expect(screen.getByText('Matched with Albert Einstein')).toBeInTheDocument();
        expect(screen.getAllByRole('img')).toHaveLength(1);
        expect(screen.getByText(/\(edited\)/)).toBeInTheDocument();
    });
});
