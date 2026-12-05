import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../firebaseConfig.js', () => ({ functions: {}, storage: {} }));
vi.mock('firebase/functions', () => ({ httpsCallable: vi.fn() }));
vi.mock('../utils/storageUtils.js', () => ({
    uploadMatchImage: vi.fn(),
    deleteUploadedMatchImage: vi.fn(),
}));

import CreateDoubleTab from './CreateDoubleTab.jsx';

const notice = () => screen.getByTestId('photo-privacy-notice');

describe('CreateDoubleTab photo notice', () => {
    it('warns that an AI-theme photo is saved publicly by default', () => {
        render(<CreateDoubleTab db={{}} userId="u1" authReady />);
        expect(notice()).toHaveTextContent(/public post that anyone can view/);
    });

    it('says local-scoring themes do not store the photo', async () => {
        const user = userEvent.setup();
        render(<CreateDoubleTab db={{}} userId="u1" authReady />);

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Animal look-alike/));

        expect(notice()).toHaveTextContent(/does not store it/);
        expect(notice()).not.toHaveTextContent(/public post/);
    });

    it('switches back to the public-post wording when an AI theme is chosen again', async () => {
        const user = userEvent.setup();
        render(<CreateDoubleTab db={{}} userId="u1" authReady />);

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        await user.click(within(await screen.findByRole('listbox')).getByText(/Cartoon look-alike/));
        expect(notice()).toHaveTextContent(/does not store it/);

        await user.click(screen.getByRole('combobox', { name: /Choose a Theme/ }));
        const options = within(await screen.findByRole('listbox')).getAllByRole('option');
        await user.click(options.at(-1));
        expect(notice()).toHaveTextContent(/public post that anyone can view/);
    });
});
