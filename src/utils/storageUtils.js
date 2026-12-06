import { getDownloadURL, ref, uploadBytes, deleteObject } from 'firebase/storage';
import { FULL_IMAGE_MAX_DIMENSION, THUMBNAIL_MAX_DIMENSION, createPairOgImage, resizeImage } from './imageUtils.js';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// Originals are shrunk in the browser before upload, so phone-sized photos are fine as input.
export const MAX_INPUT_IMAGE_BYTES = 25 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// Object names are unique, so browsers and the CDN can cache them indefinitely.
const IMMUTABLE_CACHE = 'public,max-age=31536000,immutable';

export function validateImage(file, maxBytes = MAX_IMAGE_BYTES) {
    if (!file) throw new Error('Choose an image before continuing.');
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        throw new Error('Use a JPEG, PNG, or WebP image.');
    }
    if (file.size > maxBytes) {
        throw new Error(`The image must be smaller than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    }
}

async function putImage(storage, storagePath, file, metadata) {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, file, {
        contentType: file.type,
        cacheControl: IMMUTABLE_CACHE,
        customMetadata: metadata,
    });
    return getDownloadURL(storageRef);
}

/**
 * Uploads a resized copy of the image plus a small thumbnail for list views.
 * @returns {Promise<{url: string, storagePath: string, thumbUrl: string | null, thumbPath: string | null}>}
 */
export async function uploadMatchImage(storage, userId, file, kind) {
    validateImage(file, MAX_INPUT_IMAGE_BYTES);
    const resized = await resizeImage(file, { maxDimension: FULL_IMAGE_MAX_DIMENSION });
    validateImage(resized);

    const baseName = `matches/${userId}/${Date.now()}-${crypto.randomUUID()}-${kind}`;
    const extension = resized.type.split('/')[1].replace('jpeg', 'jpg');
    const storagePath = `${baseName}.${extension}`;
    const metadata = { kind, ownerId: userId };

    const url = await putImage(storage, storagePath, resized, metadata);

    // A missing thumbnail only costs list-view performance, so never fail the upload for it.
    let thumbUrl = null;
    let thumbPath = null;
    try {
        const thumb = await resizeImage(file, {
            maxDimension: THUMBNAIL_MAX_DIMENSION,
            quality: 0.75,
            force: true,
        });
        thumbPath = `${baseName}-thumb.jpg`;
        thumbUrl = await putImage(storage, thumbPath, thumb, { ...metadata, variant: 'thumbnail' });
    } catch (error) {
        console.error('Thumbnail upload skipped:', error);
        thumbPath = null;
    }

    return { url, storagePath, thumbUrl, thumbPath };
}

/**
 * Generates and uploads a side-by-side 1200x630 Open Graph preview for a two-person pair.
 * Non-fatal: returns null if generation or upload fails so pair submission is never blocked.
 * @returns {Promise<{url: string, storagePath: string} | null>}
 */
export async function uploadPairOgImage(storage, userId, firstSource, secondSource, labels) {
    try {
        const ogFile = await createPairOgImage(firstSource, secondSource, labels);
        if (!ogFile) return null;
        validateImage(ogFile);
        const storagePath = `matches/${userId}/${Date.now()}-${crypto.randomUUID()}-og.jpg`;
        const url = await putImage(storage, storagePath, ogFile, { kind: 'pair-og', ownerId: userId });
        return { url, storagePath };
    } catch (error) {
        console.error('Pair OG image skipped:', error);
        return null;
    }
}

export function characterTypeSlug(type) {
    return String(type || 'other')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'other';
}

/**
 * Uploads a resized copy of a character photo plus a small thumbnail under images/<type>/.
 * @returns {Promise<{url: string, storagePath: string, thumbUrl: string | null, thumbPath: string | null}>}
 */
export async function uploadCharacterImage(storage, type, file) {
    validateImage(file, MAX_INPUT_IMAGE_BYTES);
    const resized = await resizeImage(file, { maxDimension: FULL_IMAGE_MAX_DIMENSION });
    validateImage(resized);

    const typeSlug = characterTypeSlug(type);
    const baseName = `images/${typeSlug}/${Date.now()}-${crypto.randomUUID()}`;
    const extension = resized.type.split('/')[1].replace('jpeg', 'jpg');
    const storagePath = `${baseName}.${extension}`;
    const metadata = { kind: 'character', type: typeSlug };

    const url = await putImage(storage, storagePath, resized, metadata);

    let thumbUrl = null;
    let thumbPath = null;
    try {
        const thumb = await resizeImage(file, {
            maxDimension: THUMBNAIL_MAX_DIMENSION,
            quality: 0.75,
            force: true,
        });
        thumbPath = `${baseName}-thumb.jpg`;
        thumbUrl = await putImage(storage, thumbPath, thumb, { ...metadata, variant: 'thumbnail' });
    } catch (error) {
        console.error('Character thumbnail upload skipped:', error);
        thumbPath = null;
    }

    return { url, storagePath, thumbUrl, thumbPath };
}

export async function deleteUploadedImage(storage, storagePath) {
    if (!storagePath) return;
    await deleteObject(ref(storage, storagePath));
}

/** Removes an uploaded image together with its thumbnail. */
export async function deleteUploadedMatchImage(storage, uploaded) {
    await Promise.allSettled([
        deleteUploadedImage(storage, uploaded?.storagePath),
        deleteUploadedImage(storage, uploaded?.thumbPath),
    ]);
}
