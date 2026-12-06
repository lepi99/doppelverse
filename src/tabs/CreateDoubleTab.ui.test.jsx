import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    findDoppel: vi.fn(),
    saveNewMatch: vi.fn(),
    handleVote: vi.fn(),
    uploadMatchImage: vi.fn(),
    deleteUploadedMatchImage: vi.fn(),
    findAnimalMatches: vi.fn(),
    findCartoonMatches: vi.fn(),
}));

vi.mock('../firebaseConfig.js', () => ({ functions: {}, storage: {} }));
vi.mock('firebase/functions', () => ({ httpsCallable: vi.fn(() => mocks.findDoppel) }));
vi.mock('../utils/storageUtils.js', () => ({
    uploadMatchImage: mocks.uploadMatchImage,
    deleteUploadedMatchImage: mocks.deleteUploadedMatchImage,
}));
vi.mock('../utils/imageUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    resizeImage: vi.fn(async (file) => file),
}));
vi.mock('../utils/firestoreUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    saveNewMatch: mocks.saveNewMatch,
    handleVote: mocks.handleVote,
}));
vi.mock('../services/animalMatchService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    findAnimalMatches: mocks.findAnimalMatches,
    findCartoonMatches: mocks.findCartoonMatches,
}));

import CreateDoubleTab from './CreateDoubleTab.jsx';
import { THEMES } from '../utils/firestoreUtils.js';

const notice = () => screen.getByTestId('photo-privacy-notice');

describe('CreateDoubleTab photo notice', () => {
    it('explains that AI themes stay private until published', () => {
        render(<CreateDoubleTab db={{}} userId="u1" authReady />);
        expect(notice()).toHaveTextContent(/nothing is stored or published unless you click Publish to community/);
    });

    it('says local-scoring themes do not store the photo', async () => {
        const user = userEvent.setup();
        render(<CreateDoubleTab db={{}} userId="u1" authReady />);

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Animal look-alike/));

        expect(notice()).toHaveTextContent(/does not store it/);
        expect(notice()).not.toHaveTextContent(/Publish to community/);
    });

    it('switches back to the opt-in AI wording when an AI theme is chosen again', async () => {
        const user = userEvent.setup();
        render(<CreateDoubleTab db={{}} userId="u1" authReady />);

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Cartoon look-alike/));
        expect(notice()).toHaveTextContent(/does not store it/);

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        const options = within(await screen.findByRole('listbox')).getAllByRole('option');
        await user.click(options.at(-1));
        expect(notice()).toHaveTextContent(/unless you click Publish to community/);
    });
});

describe('CreateDoubleTab find and vote flow', () => {
    const photo = new File(['pixels'], 'me.png', { type: 'image/png' });
    const db = { name: 'db' };
    const findButton = () => screen.getByRole('button', { name: /Find My Doppel|Finding Doppel/ });

    const renderTab = (props = {}) => render(<CreateDoubleTab db={db} userId="u1" authReady {...props} />);
    const uploadPhoto = (container, user) => user.upload(container.querySelector('input[type="file"]'), photo);

    beforeEach(() => {
        vi.clearAllMocks();
        URL.createObjectURL = vi.fn(() => 'blob:preview');
        URL.revokeObjectURL = vi.fn();
        mocks.findDoppel.mockResolvedValue({
            data: {
                celebrityMatch: 'Ada Lovelace',
                analysis: 'Same sharp gaze.',
                featureProfile: { eyes: 'dark' },
                featureEmbedding: [0.1, 0.2],
                featureModel: 'test-model',
                quota: { remaining: 19, limit: 20 },
            },
        });
        mocks.uploadMatchImage.mockResolvedValue({ url: 'https://img/full.jpg', thumbUrl: 'https://img/thumb.jpg', storagePath: 'matches/u1/me.png' });
        mocks.saveNewMatch.mockResolvedValue('match-1');
        mocks.handleVote.mockResolvedValue({ success: true, newVotes: 1 });
    });

    afterEach(() => {
        delete URL.createObjectURL;
        delete URL.revokeObjectURL;
    });

    it('keeps Find disabled until a photo is chosen', async () => {
        const user = userEvent.setup();
        const { container } = renderTab();

        expect(findButton()).toBeDisabled();
        await uploadPhoto(container, user);
        expect(findButton()).toBeEnabled();
    });

    it('asks signed-out users to sign in and blocks the search', () => {
        renderTab({ userId: null });

        expect(screen.getByText(/Sign in to use the AI matcher/)).toBeInTheDocument();
        expect(findButton()).toBeDisabled();
    });

    it('previews an AI match privately first and publishes only when the user opts in', async () => {
        const user = userEvent.setup();
        const { container } = renderTab();
        await uploadPhoto(container, user);
        await user.click(findButton());

        expect(await screen.findByText('Meet your doppel')).toBeInTheDocument();
        expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByText('Same sharp gaze.')).toBeInTheDocument();
        expect(within(container.querySelector('#result-display')).getByText(THEMES.celebrity.name)).toBeInTheDocument();

        expect(mocks.findDoppel).toHaveBeenCalledWith(expect.objectContaining({ themeId: 'celebrity', mimeType: 'image/png' }));
        expect(mocks.uploadMatchImage).not.toHaveBeenCalled();
        expect(mocks.saveNewMatch).not.toHaveBeenCalled();

        await user.click(screen.getByRole('button', { name: /Publish to community/ }));

        expect(await screen.findByText('Published to the community!')).toBeInTheDocument();
        expect(mocks.uploadMatchImage).toHaveBeenCalledWith({}, 'u1', photo, 'ai-input');
        expect(mocks.saveNewMatch).toHaveBeenCalledWith(db, 'u1', true, expect.objectContaining({
            themeId: 'celebrity',
            celebrityMatch: 'Ada Lovelace',
            imageUrl: 'https://img/full.jpg',
            thumbUrl: 'https://img/thumb.jpg',
            storagePath: 'matches/u1/me.png',
            featureModel: 'test-model',
        }));
    });

    it('records one vote after publishing and then shows the voted state', async () => {
        const user = userEvent.setup();
        const { container } = renderTab();
        await uploadPhoto(container, user);
        await user.click(findButton());
        await user.click(await screen.findByRole('button', { name: /Publish to community/ }));
        await user.click(await screen.findByRole('button', { name: /Vote Up \(0\)/ }));

        expect(mocks.handleVote).toHaveBeenCalledWith(db, 'u1', 'match-1');
        const voted = await screen.findByRole('button', { name: /Voted \(1\)/ });
        expect(voted).toBeDisabled();
    });

    it('removes the uploaded photo when publishing the match fails', async () => {
        const user = userEvent.setup();
        const uploaded = { url: 'https://img/full.jpg', thumbUrl: 'https://img/thumb.jpg', storagePath: 'matches/u1/me.png' };
        mocks.uploadMatchImage.mockResolvedValue(uploaded);
        mocks.saveNewMatch.mockRejectedValue(new Error('write denied'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = renderTab();
        await uploadPhoto(container, user);
        await user.click(findButton());
        await user.click(await screen.findByRole('button', { name: /Publish to community/ }));

        expect(await screen.findByText(/Error publishing doppel. Details: write denied/)).toBeInTheDocument();
        expect(mocks.deleteUploadedMatchImage).toHaveBeenCalledWith({}, uploaded);
        // Keeps the private preview visible so the user can retry publishing.
        expect(screen.getByRole('button', { name: /Publish to community/ })).toBeEnabled();
    });

    it('shows user-facing Cloud Function errors verbatim and prefixes others', async () => {
        const user = userEvent.setup();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.findDoppel.mockRejectedValueOnce(Object.assign(new Error('Daily limit reached.'), { code: 'functions/resource-exhausted' }));
        const { container } = renderTab();
        await uploadPhoto(container, user);

        await user.click(findButton());
        expect(await screen.findByText('Daily limit reached.')).toBeInTheDocument();

        mocks.findDoppel.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: 'functions/internal' }));
        await user.click(findButton());
        expect(await screen.findByText('Error finding doppel. Details: boom')).toBeInTheDocument();
        expect(mocks.uploadMatchImage).not.toHaveBeenCalled();
    });

    it('scores locally for an animal theme without calling the AI or saving anything', async () => {
        const user = userEvent.setup();
        mocks.findAnimalMatches.mockResolvedValue({
            matches: [{
                name: 'Golden Retriever',
                type: 'Dog Breed',
                percent: 90,
                matches: [{ category: 'Eyes', feature: 'Size', value: 'Large' }],
            }],
        });
        const { container } = renderTab();
        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Animal look-alike/));
        await uploadPhoto(container, user);
        await user.click(findButton());

        await waitFor(() => expect(screen.getByText('Your animal look-alike')).toBeInTheDocument());
        expect(screen.getAllByText('Golden Retriever').length).toBeGreaterThan(0);
        expect(mocks.findAnimalMatches).toHaveBeenCalledWith({}, photo);
        expect(mocks.findDoppel).not.toHaveBeenCalled();
        expect(mocks.uploadMatchImage).not.toHaveBeenCalled();
        expect(mocks.saveNewMatch).not.toHaveBeenCalled();
    });

    it('clears a shown result when the theme changes', async () => {
        const user = userEvent.setup();
        const { container } = renderTab();
        await uploadPhoto(container, user);
        await user.click(findButton());
        await screen.findByText('Meet your doppel');

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Cartoon look-alike/));

        expect(screen.queryByText('Meet your doppel')).not.toBeInTheDocument();
        expect(screen.getByText('Your result will appear here')).toBeInTheDocument();
    });

    it('lets users switch directly to another local category from the result panel', async () => {
        const user = userEvent.setup();
        mocks.findAnimalMatches.mockResolvedValue({
            matches: [{
                name: 'Golden Retriever',
                type: 'Dog Breed',
                percent: 90,
                matches: [{ category: 'Eyes', feature: 'Size', value: 'Large' }],
            }],
        });
        mocks.findCartoonMatches.mockResolvedValue({
            matches: [{
                name: 'Betty Boop',
                type: 'Animal Cartoon',
                percent: 82,
                matches: [{ category: 'Eyes', feature: 'Size', value: 'Large' }],
            }],
        });

        const { container } = renderTab();
        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Animal look-alike/));
        await uploadPhoto(container, user);
        await user.click(findButton());
        await screen.findByText('Your animal look-alike');

        await user.click(screen.getByRole('button', { name: /Cartoons/ }));
        expect(await screen.findByText('Your cartoon look-alike')).toBeInTheDocument();
        expect(screen.getAllByText('Betty Boop').length).toBeGreaterThan(0);
        expect(mocks.findCartoonMatches).toHaveBeenCalledWith({}, photo);
    });

    it('shows remaining daily quota, opens published post in-app, and accepts dropped photos', async () => {
        const user = userEvent.setup();
        const onOpenPair = vi.fn();
        renderTab({ onOpenPair });

        const dropzone = screen.getByTestId('photo-dropzone');
        const badFile = new File(['text'], 'notes.txt', { type: 'text/plain' });
        fireEvent.drop(dropzone, { dataTransfer: { files: [badFile] } });
        expect(screen.getByText(/Please choose a JPEG, PNG, or WebP image/)).toBeInTheDocument();

        fireEvent.drop(dropzone, { dataTransfer: { files: [photo] } });
        expect(findButton()).toBeEnabled();
        await user.click(findButton());

        expect(await screen.findByText(/19 of 20 daily AI analyses remaining/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Publish to community/ }));
        await user.click(await screen.findByRole('link', { name: 'View post' }));
        expect(onOpenPair).toHaveBeenCalledWith(expect.objectContaining({
            id: 'match-1',
            matchType: 'ai_generated',
            celebrityName: 'Ada Lovelace',
        }));
    });

    it('hides retired seasonal themes from the AI theme dropdown', async () => {
        const user = userEvent.setup();
        renderTab();
        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        const listbox = await screen.findByRole('listbox');
        expect(within(listbox).queryByText(/Portuguese Elections 2025/)).not.toBeInTheDocument();
    });
});
