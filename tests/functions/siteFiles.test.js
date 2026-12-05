import { describe, expect, it } from 'vitest';
import siteFiles from '../../functions/siteFiles.js';

const { MAX_URLS, isListablePair, renderSitemap, renderRobots } = siteFiles;

describe('renderSitemap', () => {
    it('lists public tabs and pairs with absolute URLs', () => {
        const xml = renderSitemap('https://site.example/', [
            { id: 'p_1', timestamp: Date.parse('2026-11-30T10:00:00Z') },
            { id: 'p-2' },
        ]);
        expect(xml).toContain('<loc>https://site.example/</loc>');
        expect(xml).toContain('<loc>https://site.example/browse</loc>');
        expect(xml).toContain('<loc>https://site.example/pair/p_1</loc><lastmod>2026-11-30</lastmod>');
        expect(xml).toContain('<loc>https://site.example/pair/p-2</loc></url>');
        expect(xml).not.toContain('/admin');
        expect(xml.startsWith('<?xml')).toBe(true);
    });

    it('ignores invalid timestamps', () => {
        const xml = renderSitemap('https://site.example', [{ id: 'a', timestamp: 'nope' }]);
        expect(xml).toContain('<loc>https://site.example/pair/a</loc></url>');
    });

    it('caps the number of URLs', () => {
        const pairs = Array.from({ length: MAX_URLS + 10 }, (_, index) => ({ id: `p${index}` }));
        expect(renderSitemap('https://site.example', pairs).match(/<url>/g)).toHaveLength(MAX_URLS);
    });
});

describe('isListablePair', () => {
    it('rejects malformed ids and hidden moderation states', () => {
        expect(isListablePair('p_1', { moderation: { status: 'pending' } })).toBe(true);
        expect(isListablePair('p_1', {})).toBe(true);
        expect(isListablePair('p_1', { moderation: { status: 'rejected' } })).toBe(false);
        expect(isListablePair('bad id', {})).toBe(false);
        expect(isListablePair('a/b', {})).toBe(false);
    });
});

describe('isHiddenPair', () => {
    it('treats rejected, removed and hidden pairs as hidden', () => {
        for (const status of ['rejected', 'removed', 'hidden']) {
            expect(siteFiles.isHiddenPair({ moderation: { status } })).toBe(true);
        }
        expect(siteFiles.isHiddenPair({ moderation: { status: 'approved' } })).toBe(false);
        expect(siteFiles.isHiddenPair({})).toBe(false);
    });
});

describe('renderRobots', () => {
    it('points to the sitemap and blocks admin paths', () => {
        const robots = renderRobots('https://site.example/');
        expect(robots).toContain('Disallow: /admin/');
        expect(robots).toContain('Sitemap: https://site.example/sitemap.xml');
    });
});
