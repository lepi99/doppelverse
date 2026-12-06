import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeCoverCrop, fitWithin, renamedForType, resizeImage } from './imageUtils.js';

describe('fitWithin', () => {
    it('scales the longest side down and keeps the aspect ratio', () => {
        expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
        expect(fitWithin(3000, 4000, 1000)).toEqual({ width: 750, height: 1000 });
    });

    it('never upscales', () => {
        expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    });

    it('keeps dimensions at least 1px', () => {
        expect(fitWithin(10000, 1, 100)).toEqual({ width: 100, height: 1 });
    });
});

describe('renamedForType', () => {
    it('swaps the extension to match the encoded type', () => {
        expect(renamedForType('photo.PNG', 'image/jpeg')).toBe('photo.jpg');
        expect(renamedForType('a.b.jpeg', 'image/webp')).toBe('a.b.webp');
        expect(renamedForType('', 'image/jpeg')).toBe('image.jpg');
    });
});

describe('resizeImage', () => {
    afterEach(() => vi.unstubAllGlobals());

    function stubBrowser({ width, height, encodedSize }) {
        const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' };
        const canvas = {
            width: 0,
            height: 0,
            getContext: () => context,
            toBlob: (callback, type) => callback(new Blob([new Uint8Array(encodedSize)], { type })),
        };
        const bitmap = { width, height, close: vi.fn() };
        vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
        vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
        return { canvas, bitmap, context };
    }

    const fileOf = (size, type = 'image/jpeg', name = 'photo.jpg') =>
        new File([new Uint8Array(size)], name, { type });

    it('downscales large images to the requested dimension', async () => {
        const { canvas, bitmap } = stubBrowser({ width: 4000, height: 3000, encodedSize: 200_000 });
        const result = await resizeImage(fileOf(5_000_000), { maxDimension: 1600 });
        expect(canvas.width).toBe(1600);
        expect(canvas.height).toBe(1200);
        expect(result.size).toBe(200_000);
        expect(result.type).toBe('image/jpeg');
        expect(bitmap.close).toHaveBeenCalled();
    });

    it('returns small images unchanged', async () => {
        stubBrowser({ width: 800, height: 600, encodedSize: 10 });
        const file = fileOf(100_000);
        expect(await resizeImage(file, { maxDimension: 1600 })).toBe(file);
    });

    it('re-encodes small images when forced (thumbnails)', async () => {
        const { canvas } = stubBrowser({ width: 800, height: 600, encodedSize: 5_000 });
        const result = await resizeImage(fileOf(100_000), { maxDimension: 400, force: true });
        expect(canvas.width).toBe(400);
        expect(result.size).toBe(5_000);
    });

    it('keeps the original when re-encoding would not shrink it', async () => {
        stubBrowser({ width: 1000, height: 1000, encodedSize: 900_000 });
        const file = fileOf(800_000, 'image/png', 'shot.png');
        expect(await resizeImage(file, { maxDimension: 1600 })).toBe(file);
    });

    it('reports unreadable images', async () => {
        vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('bad'); }));
        await expect(resizeImage(fileOf(10), { maxDimension: 100 })).rejects.toThrow('could not be read');
    });
});

describe('computeCoverCrop', () => {
    it('center-crops wide landscapes horizontally', () => {
        expect(computeCoverCrop(1200, 600, 600, 600)).toEqual({ sx: 300, sy: 0, sw: 600, sh: 600 });
    });

    it('crops tall portraits biased slightly toward the top to keep faces framed', () => {
        expect(computeCoverCrop(600, 1000, 600, 600)).toEqual({ sx: 0, sy: 100, sw: 600, sh: 600 });
    });
});
