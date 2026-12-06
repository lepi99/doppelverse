import { describe, expect, it } from 'vitest';
import pageMeta from '../../functions/pageMeta.js';

const { escapeHtml, pairIdFromPath, renderPairHtml, renderNotFoundHtml } = pageMeta;

const shell = '<!DOCTYPE html><html><head><meta charSet="utf-8"/><title>Default</title>'
    + '<meta name="description" content="default"/><meta property="og:title" content="default"/>'
    + '<link rel="icon" href="/d-logo.svg"/></head><body><div id="__next"></div></body></html>';

describe('pairIdFromPath', () => {
    it('accepts valid ids and rejects the rest', () => {
        expect(pairIdFromPath('/pair/abc_1-2')).toBe('abc_1-2');
        expect(pairIdFromPath('/pair/abc_1-2/')).toBe('abc_1-2');
        expect(pairIdFromPath('/pair/')).toBeNull();
        expect(pairIdFromPath('/pair/a/b')).toBeNull();
        expect(pairIdFromPath('/pair/a%2Fb')).toBeNull();
        expect(pairIdFromPath('/pair/%E0%A4%A')).toBeNull();
        expect(pairIdFromPath('/other/abc')).toBeNull();
    });
});

describe('renderPairHtml', () => {
    const pair = {
        celebrityName: 'Ana',
        analysis: 'Same eyes & smile',
        userImageUrl: 'https://img.example/u.png',
    };

    it('replaces default meta with pair-specific tags', () => {
        const html = renderPairHtml(shell, pair, 'https://site.example/', 'p1');
        expect(html).toContain('<title>Ana | Doppelverse</title>');
        expect(html).not.toContain('Default');
        expect(html.match(/og:title/g)).toHaveLength(1);
        expect(html).toContain('<link rel="canonical" href="https://site.example/pair/p1">');
        expect(html).toContain('content="Same eyes &amp; smile"');
        expect(html).toContain('og:image" content="https://img.example/u.png"');
        expect(html).toContain('summary_large_image');
        expect(html).toContain('<link rel="icon" href="/d-logo.svg"/>');
    });

    it('escapes untrusted text', () => {
        const html = renderPairHtml(shell, { ...pair, celebrityName: '"><script>alert(1)</script>' }, 'https://site.example', 'p1');
        expect(html).not.toContain('<script>alert');
        expect(html).toContain('&lt;script&gt;');
    });

    it('skips data: and non-https images', () => {
        const html = renderPairHtml(shell, { ...pair, userImageUrl: 'data:image/png;base64,AAAA', famousImageUrl: 'http://x/y.png' }, 'https://site.example', 'p1');
        expect(html).not.toContain('og:image');
        expect(html).toContain('"summary"');
    });

    it('names two-person suggestions', () => {
        const html = renderPairHtml(shell, { matchType: 'user_suggested', celebrityName: 'Ana', candidateName: 'Bo' }, 'https://site.example', 'p1');
        expect(html).toContain('<title>Ana vs. Bo | Doppelverse</title>');
    });

    it('prefers the stitched side-by-side OG image and includes dimensions', () => {
        const html = renderPairHtml(
            shell,
            { ...pair, ogImageUrl: 'https://img.example/side-by-side.jpg' },
            'https://site.example',
            'p1',
        );
        expect(html).toContain('og:image" content="https://img.example/side-by-side.jpg"');
        expect(html).toContain('og:image:width" content="1200"');
        expect(html).toContain('og:image:height" content="630"');
    });
});

describe('renderNotFoundHtml', () => {
    it('marks the page noindex', () => {
        const html = renderNotFoundHtml(shell);
        expect(html).toContain('noindex');
        expect(html).toContain('Doppel not found');
    });
});

describe('escapeHtml', () => {
    it('escapes quotes and angle brackets', () => {
        expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
    });
});
