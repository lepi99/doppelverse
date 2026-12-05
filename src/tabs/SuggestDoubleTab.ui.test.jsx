import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    fetchRecentMatches: vi.fn(),
    saveUserSuggestedMatch: vi.fn(),
}));

vi.mock('../firebaseConfig.js', () => ({ storage: {} }));
vi.mock('../utils/storageUtils.js', () => ({
    uploadMatchImage: vi.fn(),
    deleteUploadedMatchImage: vi.fn(),
}));
vi.mock('../utils/matchQueries.js', () => ({ fetchRecentMatches: mocks.fetchRecentMatches }));
vi.mock('../utils/firestoreUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    saveUserSuggestedMatch: mocks.saveUserSuggestedMatch,
}));

import SuggestDoubleTab from './SuggestDoubleTab.jsx';

const existingMatches = [{
    matchType: 'user_suggested',
    celebrityName: 'Ada Lovelace',
    candidateName: 'Grace Hopper',
    famousImageUrl: 'https://example.com/ada.jpg',
    userImageUrl: 'https://example.com/grace.jpg',
    customTags: ['Pioneer'],
}];

const db = { name: 'db' };
const submitButton = () => screen.getByRole('button', { name: /Submit Doppel for Voting/ });

async function fillForm(user) {
    await user.type(screen.getByRole('combobox', { name: /First Person's Name/ }), 'Ada Lovelace');
    await user.click(await screen.findByRole('button', { name: /Use existing photo 1 of Ada Lovelace/ }));
    await user.type(screen.getByRole('combobox', { name: /Second Person's Name/ }), 'Grace Hopper');
    await user.click(await screen.findByRole('button', { name: /Use existing photo 1 of Grace Hopper/ }));
    await user.type(screen.getByRole('textbox', { name: /Why are they a great match/ }), 'Same sharp gaze');
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchRecentMatches.mockResolvedValue(existingMatches);
    mocks.saveUserSuggestedMatch.mockResolvedValue('new-pair-id');
});

describe('SuggestDoubleTab', () => {
    it('asks signed-out visitors to sign in and keeps submit disabled', async () => {
        render(<SuggestDoubleTab db={db} userId={null} authReady />);
        expect(screen.getByText('Sign in to submit a doppel.')).toBeInTheDocument();
        expect(screen.getByTestId('photo-privacy-notice')).toHaveTextContent(/shown publicly/);
        expect(submitButton()).toBeDisabled();
        await waitFor(() => expect(screen.queryByText(/Loading existing people/)).not.toBeInTheDocument());
    });

    it('keeps submit disabled until both people, photos, and a reason are provided', async () => {
        const user = userEvent.setup();
        render(<SuggestDoubleTab db={db} userId="u1" authReady />);
        await waitFor(() => expect(screen.queryByText(/Loading existing people/)).not.toBeInTheDocument());

        expect(submitButton()).toBeDisabled();
        await user.type(screen.getByRole('combobox', { name: /First Person's Name/ }), 'Ada Lovelace');
        await user.click(await screen.findByRole('button', { name: /Use existing photo 1 of Ada Lovelace/ }));
        expect(submitButton()).toBeDisabled();
    });

    it('recognises existing people, submits the pair, and refreshes the name list', async () => {
        const user = userEvent.setup();
        render(<SuggestDoubleTab db={db} userId="u1" authReady />);
        await waitFor(() => expect(screen.queryByText(/Loading existing people/)).not.toBeInTheDocument());

        await fillForm(user);
        expect(screen.getAllByText(/Found in the database/)).toHaveLength(2);
        expect(submitButton()).toBeEnabled();

        await user.click(submitButton());

        expect(await screen.findByText(/Your doppel has been submitted/)).toBeInTheDocument();
        expect(mocks.saveUserSuggestedMatch).toHaveBeenCalledTimes(1);
        const [calledDb, userId, authReady, first, second, secondImage, firstImage, themeId, , description] =
            mocks.saveUserSuggestedMatch.mock.calls[0];
        expect(calledDb).toBe(db);
        expect([userId, authReady]).toEqual(['u1', true]);
        expect(first.name).toBe('Ada Lovelace');
        expect(second.name).toBe('Grace Hopper');
        expect(firstImage).toBe('https://example.com/ada.jpg');
        expect(secondImage).toBe('https://example.com/grace.jpg');
        expect(themeId).toBe('celebrity');
        expect(description).toBe('Same sharp gaze');
        expect(mocks.fetchRecentMatches).toHaveBeenCalledTimes(2);
        expect(submitButton()).toBeDisabled();
    });

    it('shows the error and keeps the form when saving fails', async () => {
        mocks.saveUserSuggestedMatch.mockResolvedValue(null);
        const user = userEvent.setup();
        render(<SuggestDoubleTab db={db} userId="u1" authReady />);
        await waitFor(() => expect(screen.queryByText(/Loading existing people/)).not.toBeInTheDocument());

        await fillForm(user);
        await user.click(submitButton());

        expect(await screen.findByText(/Submission Error/)).toBeInTheDocument();
        expect(screen.queryByText(/Your doppel has been submitted/)).not.toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: /Why are they a great match/ })).toHaveValue('Same sharp gaze');
        expect(mocks.fetchRecentMatches).toHaveBeenCalledTimes(1);
    });

    it('still works when existing names cannot be loaded', async () => {
        mocks.fetchRecentMatches.mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<SuggestDoubleTab db={db} userId="u1" authReady />);
        expect(await screen.findByText(/Existing names could not be loaded/)).toBeInTheDocument();
    });
});
