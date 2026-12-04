export const FULL_IMAGE_MAX_DIMENSION = 1600;
export const AI_IMAGE_MAX_DIMENSION = 1024;
export const THUMBNAIL_MAX_DIMENSION = 400;

// Images already within the size limit and under this many bytes are left untouched.
const SKIP_RESIZE_BYTES = 1024 * 1024;

/** Scales dimensions down to fit within maxDimension, never upscaling. */
export function fitWithin(width, height, maxDimension) {
    const longest = Math.max(width, height);
    if (!longest || longest <= maxDimension) return { width, height };
    const scale = maxDimension / longest;
    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    };
}

export function renamedForType(name, type) {
    const extension = type === 'image/webp' ? 'webp' : 'jpg';
    const base = String(name || 'image').replace(/\.[^./\\]+$/, '');
    return `${base}.${extension}`;
}

async function decodeImage(file) {
    if (typeof createImageBitmap === 'function') {
        return createImageBitmap(file);
    }
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('decode failed'));
        };
        image.src = url;
    });
}

function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))),
            type,
            quality
        );
    });
}

/**
 * Downscales and re-encodes an image in the browser.
 * @param {File} file
 * @param {{maxDimension: number, quality?: number, type?: string, force?: boolean}} options
 *   force: always re-encode, even when the image is already small (used for thumbnails).
 * @returns {Promise<File>} the resized file, or the original when resizing would not help.
 */
export async function resizeImage(file, { maxDimension, quality = 0.85, type = 'image/jpeg', force = false }) {
    let source;
    try {
        source = await decodeImage(file);
    } catch {
        throw new Error('This image could not be read. Try a different JPEG, PNG, or WebP file.');
    }

    try {
        const width = source.width;
        const height = source.height;
        const target = fitWithin(width, height, maxDimension);
        const needsResize = target.width !== width || target.height !== height;

        if (!force && !needsResize && file.size <= SKIP_RESIZE_BYTES && file.type !== 'image/png') {
            return file;
        }

        const canvas = document.createElement('canvas');
        canvas.width = target.width;
        canvas.height = target.height;
        const context = canvas.getContext('2d');
        // JPEG has no alpha channel; avoid black backgrounds for transparent PNGs.
        context.fillStyle = '#fff';
        context.fillRect(0, 0, target.width, target.height);
        context.drawImage(source, 0, 0, target.width, target.height);

        const blob = await canvasToBlob(canvas, type, quality);
        if (!force && !needsResize && blob.size >= file.size) return file;

        return new File([blob], renamedForType(file.name, blob.type || type), {
            type: blob.type || type,
            lastModified: Date.now(),
        });
    } finally {
        source.close?.();
    }
}
