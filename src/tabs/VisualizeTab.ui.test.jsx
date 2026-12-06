import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ fetchCharactersPage: vi.fn() }));

vi.mock('../utils/matchQueries.js', () => ({ fetchCharactersPage: mocks.fetchCharactersPage }));

import VisualizeTab from './VisualizeTab.jsx';

const db = { name: 'db' };
const character = (id) => ({ id, name: `Character ${id}`, type: 'cartoon', photo: `https://example.com/${id}.jpg` });

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('VisualizeTab', () => {
    it('asks signed-out visitors to log in without querying', async () => {
        render(<VisualizeTab db={db} userId={null} />);
        expect(await screen.findByText(/Please log in/)).toBeInTheDocument();
        expect(mocks.fetchCharactersPage).not.toHaveBeenCalled();
    });

    it('shows the first page and loads more with the cursor', async () => {
        const cursor = { id: 'c2' };
        mocks.fetchCharactersPage
            .mockResolvedValueOnce({ characters: [character('c1'), character('c2')], cursor, hasMore: true })
            .mockResolvedValueOnce({ characters: [character('c2'), character('c3')], cursor: { id: 'c3' }, hasMore: false });
        const user = userEvent.setup();
        render(<VisualizeTab db={db} userId="u1" />);

        expect(await screen.findByText('Character c1')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Load more characters' }));

        expect(await screen.findByText('Character c3')).toBeInTheDocument();
        expect(mocks.fetchCharactersPage).toHaveBeenLastCalledWith(db, { cursor });
        // The overlapping c2 is not duplicated, and the button disappears on the last page.
        expect(screen.getAllByText('Character c2')).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Load more characters' })).not.toBeInTheDocument();
    });

    it('explains an empty database', async () => {
        mocks.fetchCharactersPage.mockResolvedValue({ characters: [], cursor: null, hasMore: false });
        render(<VisualizeTab db={db} userId="u1" />);
        expect(await screen.findByText(/No characters found/)).toBeInTheDocument();
    });

    it('shows an error when the first page fails', async () => {
        mocks.fetchCharactersPage.mockRejectedValue(new Error('denied'));
        render(<VisualizeTab db={db} userId="u1" />);
        expect(await screen.findByText(/Failed to fetch characters/)).toBeInTheDocument();
    });

    it('keeps the loaded characters and offers a retry when loading more fails', async () => {
        mocks.fetchCharactersPage
            .mockResolvedValueOnce({ characters: [character('c1')], cursor: { id: 'c1' }, hasMore: true })
            .mockRejectedValueOnce(new Error('offline'));
        const user = userEvent.setup();
        render(<VisualizeTab db={db} userId="u1" />);

        await user.click(await screen.findByRole('button', { name: 'Load more characters' }));

        expect(await screen.findByText(/Could not load more characters/)).toBeInTheDocument();
        expect(screen.getByText('Character c1')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Load more characters' })).toBeEnabled();
    });

    it('uses thumbnails when available and only links http(s) photo credits', async () => {
        mocks.fetchCharactersPage.mockResolvedValue({
            characters: [
                { ...character('c1'), photoThumb: 'https://example.com/c1-thumb.jpg', photo_credit: 'https://commons.wikimedia.org/wiki/File:Test.jpg' },
                { ...character('c2'), photo_credit: 'Jane Doe (CC BY 4.0)' },
            ],
            cursor: null,
            hasMore: false,
        });
        render(<VisualizeTab db={db} userId="u1" />);

        expect(await screen.findByAltText('Character c1')).toHaveAttribute('src', 'https://example.com/c1-thumb.jpg');
        expect(screen.getByRole('link', { name: 'https://commons.wikimedia.org/wiki/File:Test.jpg' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Test.jpg');
        expect(screen.getByText(/Jane Doe \(CC BY 4.0\)/)).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /Jane Doe/ })).not.toBeInTheDocument();
    });
});
