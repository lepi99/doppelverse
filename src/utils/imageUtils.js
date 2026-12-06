export const FULL_IMAGE_MAX_DIMENSION = 1600;
export const AI_IMAGE_MAX_DIMENSION = 1024;
export const THUMBNAIL_MAX_DIMENSION = 400;
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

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

/**
 * Computes source crop bounds to cover a destination rectangle, biased slightly toward
 * the upper third so faces in portraits stay framed.
 */
export function computeCoverCrop(srcWidth, srcHeight, destWidth, destHeight) {
    if (!srcWidth || !srcHeight || !destWidth || !destHeight) {
        return { sx: 0, sy: 0, sw: srcWidth || 0, sh: srcHeight || 0 };
    }
    const srcRatio = srcWidth / srcHeight;
    const destRatio = destWidth / destHeight;
    if (srcRatio > destRatio) {
        const sw = srcHeight * destRatio;
        return { sx: (srcWidth - sw) / 2, sy: 0, sw, sh: srcHeight };
    }
    const sh = srcWidth / destRatio;
    const sy = Math.max(0, (srcHeight - sh) * 0.25);
    return { sx: 0, sy, sw: srcWidth, sh };
}

async function decodeSource(source) {
    if (source instanceof Blob) {
        return decodeImage(source);
    }
    if (typeof source === 'string' && source) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.crossOrigin = 'anonymous';
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('remote image decode failed'));
            image.src = source;
        });
    }
    throw new Error('unsupported image source');
}

function truncateLabel(text, max = 28) {
    const clean = String(text || '').trim();
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/**
 * Composites two photos side by side into a 1200x630 Open Graph preview JPEG.
 * Returns null if either image cannot be decoded or drawn (e.g., CORS-restricted URL).
 */
export async function createPairOgImage(firstSource, secondSource, { firstName = '', secondName = '' } = {}) {
    if (typeof document === 'undefined' || !firstSource || !secondSource) return null;
    let firstImage;
    let secondImage;
    try {
        [firstImage, secondImage] = await Promise.all([decodeSource(firstSource), decodeSource(secondSource)]);
    } catch {
        return null;
    }

    try {
        const canvas = document.createElement('canvas');
        canvas.width = OG_IMAGE_WIDTH;
        canvas.height = OG_IMAGE_HEIGHT;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const divider = 8;
        const halfWidth = (OG_IMAGE_WIDTH - divider) / 2;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT);

        const drawHalf = (image, dx) => {
            const w = image.naturalWidth || image.width;
            const h = image.naturalHeight || image.height;
            const crop = computeCoverCrop(w, h, halfWidth, OG_IMAGE_HEIGHT);
            ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, dx, 0, halfWidth, OG_IMAGE_HEIGHT);
        };

        drawHalf(firstImage, 0);
        drawHalf(secondImage, halfWidth + divider);

        // Center divider
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(halfWidth, 0, divider, OG_IMAGE_HEIGHT);

        // Bottom caption gradient for readability
        const gradient = ctx.createLinearGradient(0, OG_IMAGE_HEIGHT - 130, 0, OG_IMAGE_HEIGHT);
        gradient.addColorStop(0, 'rgba(15, 23, 42, 0)');
        gradient.addColorStop(1, 'rgba(15, 23, 42, 0.82)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, OG_IMAGE_HEIGHT - 130, OG_IMAGE_WIDTH, 130);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
        ctx.textBaseline = 'bottom';
        ctx.textAlign = 'center';
        if (firstName) ctx.fillText(truncateLabel(firstName), halfWidth / 2, OG_IMAGE_HEIGHT - 26);
        if (secondName) ctx.fillText(truncateLabel(secondName), halfWidth + divider + halfWidth / 2, OG_IMAGE_HEIGHT - 26);

        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
        return new File([blob], 'pair-og.jpg', { type: 'image/jpeg', lastModified: Date.now() });
    } catch {
        return null;
    } finally {
        firstImage.close?.();
        secondImage.close?.();
    }
}

/**
 * Renders a shareable side-by-side result card (1200x760 JPEG) entirely in the browser
 * for local-scoring matches so users can share without uploading their photo.
 */
export async function createMatchShareCard({
    userImage,
    matchImage,
    matchEmoji = '🐾',
    matchName = '',
    subtitle = '',
    percent = 0,
    heading = 'Your look-alike',
}) {
    if (typeof document === 'undefined' || !userImage) return null;
    let userDecoded = null;
    let matchDecoded = null;
    try {
        userDecoded = await decodeSource(userImage);
        if (matchImage) {
            try {
                matchDecoded = await decodeSource(matchImage);
            } catch {
                matchDecoded = null;
            }
        }
    } catch {
        return null;
    }

    try {
        const width = 1200;
        const height = 760;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#f5f3ff');
        bg.addColorStop(1, '#fdf2f8');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        // Header
        ctx.fillStyle = '#7c3aed';
        ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('DOPPELVERSE', 48, 34);

        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
        ctx.fillText(truncateLabel(heading, 42), 48, 68);

        // Side-by-side frames
        const frameTop = 136;
        const frameWidth = 536;
        const frameHeight = 456;
        const leftX = 48;
        const rightX = 616;

        const drawPhotoInFrame = (image, x) => {
            const w = image.naturalWidth || image.width;
            const h = image.naturalHeight || image.height;
            const crop = computeCoverCrop(w, h, frameWidth, frameHeight);
            ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, x, frameTop, frameWidth, frameHeight);
        };

        drawPhotoInFrame(userDecoded, leftX);

        if (matchDecoded) {
            drawPhotoInFrame(matchDecoded, rightX);
        } else {
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(rightX, frameTop, frameWidth, frameHeight);
            ctx.font = '160px system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(matchEmoji, rightX + frameWidth / 2, frameTop + frameHeight / 2);
        }

        // Caption strip under frames
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`${truncateLabel(matchName, 34)}  ·  ${percent}% match`, 48, 620);

        ctx.fillStyle = '#64748b';
        ctx.font = '24px system-ui, -apple-system, sans-serif';
        ctx.fillText(subtitle || 'Look-alike match', 48, 668);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#7c3aed';
        ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
        ctx.fillText('doppelverse.web.app', width - 48, 668);

        return await canvasToBlob(canvas, 'image/jpeg', 0.88);
    } catch {
        return null;
    } finally {
        userDecoded?.close?.();
        matchDecoded?.close?.();
    }
}

export function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** True when the browser supports sharing an image File via the Web Share API. */
export function canShareFiles() {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || typeof File === 'undefined') {
        return false;
    }
    try {
        return navigator.canShare({ files: [new File([''], 'share.jpg', { type: 'image/jpeg' })] });
    } catch {
        return false;
    }
}

/**
 * Shares an image Blob using the native Web Share API.
 * Returns 'shared', 'cancelled', or 'unsupported'.
 */
export async function shareImageBlob(blob, filename, { title = 'Doppelverse match', text = '' } = {}) {
    if (!canShareFiles()) return 'unsupported';
    const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
    try {
        await navigator.share({ title, text, files: [file] });
        return 'shared';
    } catch (error) {
        if (error?.name === 'AbortError') return 'cancelled';
        return 'unsupported';
    }
}

function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
            if (lines.length === maxLines - 1) break;
        }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
        lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:\s]+$/, '')}…`;
    }
    return lines;
}

/**
 * Renders a shareable result card (1200x700 JPEG) for an AI-themed match entirely in the
 * browser so users can share their result privately without uploading it.
 */
export async function createAiMatchShareCard({
    userImage,
    matchName = '',
    themeName = '',
    analysis = '',
}) {
    if (typeof document === 'undefined' || !userImage) return null;
    let userDecoded = null;
    try {
        userDecoded = await decodeSource(userImage);
    } catch {
        return null;
    }

    try {
        const width = 1200;
        const height = 700;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#eef2ff');
        bg.addColorStop(1, '#fdf2f8');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        // User photo on left
        const photoX = 48;
        const photoY = 48;
        const photoW = 460;
        const photoH = 604;
        const w = userDecoded.naturalWidth || userDecoded.width;
        const h = userDecoded.naturalHeight || userDecoded.height;
        const crop = computeCoverCrop(w, h, photoW, photoH);
        ctx.drawImage(userDecoded, crop.sx, crop.sy, crop.sw, crop.sh, photoX, photoY, photoW, photoH);

        // Text panel on right
        const textX = 556;
        const textMaxW = width - textX - 48;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        ctx.fillStyle = '#7c3aed';
        ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
        ctx.fillText('DOPPELVERSE', textX, 60);

        if (themeName) {
            ctx.fillStyle = '#475569';
            ctx.font = '600 24px system-ui, -apple-system, sans-serif';
            ctx.fillText(truncateLabel(themeName, 44), textX, 102);
        }

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 52px system-ui, -apple-system, sans-serif';
        const titleLines = wrapCanvasText(ctx, matchName || 'Your Doppel', textMaxW, 2);
        let cursorY = 160;
        for (const line of titleLines) {
            ctx.fillText(line, textX, cursorY);
            cursorY += 62;
        }

        cursorY += 16;
        ctx.fillStyle = '#334155';
        ctx.font = '26px system-ui, -apple-system, sans-serif';
        const bodyLines = wrapCanvasText(ctx, analysis, textMaxW, 8);
        for (const line of bodyLines) {
            ctx.fillText(line, textX, cursorY);
            cursorY += 38;
        }

        ctx.fillStyle = '#7c3aed';
        ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
        ctx.fillText('doppelverse.web.app', textX, height - 80);

        return await canvasToBlob(canvas, 'image/jpeg', 0.88);
    } catch {
        return null;
    } finally {
        userDecoded?.close?.();
    }
}
