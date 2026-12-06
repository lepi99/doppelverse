import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    addDoc: vi.fn(),
    collection: vi.fn((_db, name) => ({ name })),
    serverTimestamp: vi.fn(() => 'SERVER_TS'),
    uploadCharacterImage: vi.fn(),
    deleteUploadedMatchImage: vi.fn(),
}));

vi.mock('../firebaseConfig.js', () => ({ db: { name: 'default-db' }, storage: { name: 'storage' } }));
vi.mock('firebase/firestore', () => ({
    addDoc: mocks.addDoc,
    collection: mocks.collection,
    serverTimestamp: mocks.serverTimestamp,
}));
vi.mock('../utils/storageUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    uploadCharacterImage: mocks.uploadCharacterImage,
    deleteUploadedMatchImage: mocks.deleteUploadedMatchImage,
}));

import CharacterUploader from './CharacterUploader.jsx';

const vocabulary = {
    Eyes: {
        Size: ['Small', 'Large'],
    },
};

const photo = new File(['pixels'], 'char.png', { type: 'image/png' });
const db = { name: 'db' };

beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:char-preview');
    URL.revokeObjectURL = vi.fn();
    globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => vocabulary,
    });
    mocks.uploadCharacterImage.mockResolvedValue({
        url: 'https://img/full.jpg',
        thumbUrl: 'https://img/thumb.jpg',
        storagePath: 'images/human/1.jpg',
        thumbPath: 'images/human/1-thumb.jpg',
    });
    mocks.addDoc.mockResolvedValue({ id: 'char-42' });
});

afterEach(() => {
    delete URL.createObjectURL;
    delete URL.revokeObjectURL;
    vi.restoreAllMocks();
});

describe('CharacterUploader', () => {
    it('asks signed-out users to log in', () => {
        render(<CharacterUploader db={db} userId={null} />);
        expect(screen.getByText(/Please log in to upload characters/)).toBeInTheDocument();
    });

    it('uploads a resized character photo with optional vocabulary features and saves metadata', async () => {
        const user = userEvent.setup();
        const { container } = render(<CharacterUploader db={db} userId="admin-1" />);

        expect(screen.getByRole('heading', { level: 1, name: /Upload New Character/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Upload Character' })).toBeDisabled();

        await user.type(screen.getByLabelText(/Name/), 'Frida Kahlo');
        await user.type(screen.getByLabelText(/Photo Credit/), 'https://commons.wikimedia.org/wiki/File:Frida.jpg');
        await user.upload(container.querySelector('input[type="file"]'), photo);

        // Select an optional facial feature from the vocabulary accordion.
        await user.click(await screen.findByText('Eyes'));
        await user.click(screen.getByRole('button', { name: 'Large' }));
        expect(screen.getByText('1 selected')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Upload Character' }));

        expect(await screen.findByText(/Successfully uploaded Frida Kahlo! Document ID: char-42/)).toBeInTheDocument();
        expect(mocks.uploadCharacterImage).toHaveBeenCalledWith({ name: 'storage' }, 'Human', photo);
        expect(mocks.addDoc).toHaveBeenCalledWith(
            { name: 'characters' },
            expect.objectContaining({
                name: 'Frida Kahlo',
                type: 'Human',
                photo: 'https://img/full.jpg',
                photoThumb: 'https://img/thumb.jpg',
                storagePath: 'images/human/1.jpg',
                photo_credit: 'https://commons.wikimedia.org/wiki/File:Frida.jpg',
                features: { Eyes: { Size: ['Large'] } },
                createdBy: 'admin-1',
            }),
        );
        expect(screen.getByText('0 selected')).toBeInTheDocument();
    });

    it('rolls back uploaded Storage files when Firestore write fails', async () => {
        const user = userEvent.setup();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const uploaded = {
            url: 'https://img/full.jpg',
            thumbUrl: 'https://img/thumb.jpg',
            storagePath: 'images/human/1.jpg',
            thumbPath: 'images/human/1-thumb.jpg',
        };
        mocks.uploadCharacterImage.mockResolvedValue(uploaded);
        mocks.addDoc.mockRejectedValue(new Error('permission-denied'));

        const { container } = render(<CharacterUploader db={db} userId="admin-1" />);
        await user.type(screen.getByLabelText(/Name/), 'Ada');
        await user.upload(container.querySelector('input[type="file"]'), photo);
        await user.click(screen.getByRole('button', { name: 'Upload Character' }));

        expect(await screen.findByText(/Upload failed: permission-denied/)).toBeInTheDocument();
        expect(mocks.deleteUploadedMatchImage).toHaveBeenCalledWith({ name: 'storage' }, uploaded);
    });

    it('still allows uploading when the feature vocabulary fails to load', async () => {
        globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline'));
        render(<CharacterUploader db={db} userId="admin-1" />);
        await waitFor(() => expect(screen.getByText(/Feature vocabulary could not be loaded/)).toBeInTheDocument());
    });
});
