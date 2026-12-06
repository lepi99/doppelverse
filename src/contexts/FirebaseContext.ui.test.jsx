import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    authCallback: null,
    onAuthStateChanged: vi.fn(),
    getIdTokenResult: vi.fn(),
    getRedirectResult: vi.fn(),
    fetchUserReactions: vi.fn(),
}));

vi.mock('../firebaseConfig.js', () => ({ auth: { currentUser: null }, db: { name: 'db' } }));
vi.mock('firebase/auth', () => ({
    onAuthStateChanged: mocks.onAuthStateChanged,
    getIdTokenResult: mocks.getIdTokenResult,
    getRedirectResult: mocks.getRedirectResult,
}));
vi.mock('../utils/votes.js', () => ({
    fetchUserReactions: mocks.fetchUserReactions,
}));

import { FirebaseProvider } from './FirebaseContext.jsx';
import { useFirebase } from '../hooks/useFirebase.js';

function Consumer({ id }) {
    const { userId, userReactions, recordReaction } = useFirebase();
    return (
        <div>
            <span data-testid={`consumer-${id}`}>{`${userId || 'anon'}:${userReactions.p1 || 'none'}:${userReactions.p2 || 'none'}`}</span>
            <button type="button" onClick={() => recordReaction('p2', 'up')}>Vote {id}</button>
        </div>
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.authCallback = null;
    mocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
        mocks.authCallback = callback;
        return vi.fn();
    });
    mocks.getIdTokenResult.mockResolvedValue({ claims: {} });
    mocks.getRedirectResult.mockResolvedValue(null);
    mocks.fetchUserReactions.mockResolvedValue({ p1: 'like' });
});

describe('FirebaseProvider', () => {
    it('shares a single auth listener and single user-reactions fetch across many consumers', async () => {
        const user = userEvent.setup();
        render(
            <FirebaseProvider>
                <Consumer id="a" />
                <Consumer id="b" />
                <Consumer id="c" />
            </FirebaseProvider>,
        );

        expect(mocks.onAuthStateChanged).toHaveBeenCalledTimes(1);
        expect(mocks.getRedirectResult).toHaveBeenCalledTimes(1);

        await act(async () => {
            await mocks.authCallback({ uid: 'u1' });
        });

        expect(await screen.findByTestId('consumer-a')).toHaveTextContent('u1:like:none');
        expect(screen.getByTestId('consumer-b')).toHaveTextContent('u1:like:none');
        expect(screen.getByTestId('consumer-c')).toHaveTextContent('u1:like:none');
        expect(mocks.fetchUserReactions).toHaveBeenCalledTimes(1);

        // Recording a reaction from one consumer updates all siblings immediately.
        await user.click(screen.getByRole('button', { name: 'Vote a' }));
        expect(screen.getByTestId('consumer-b')).toHaveTextContent('u1:like:up');
        expect(screen.getByTestId('consumer-c')).toHaveTextContent('u1:like:up');

        // Signing out clears cached reactions without extra queries.
        await act(async () => {
            await mocks.authCallback(null);
        });
        expect(screen.getByTestId('consumer-a')).toHaveTextContent('anon:none:none');
        expect(mocks.fetchUserReactions).toHaveBeenCalledTimes(1);
    });
});
