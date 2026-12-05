import { describe, expect, it } from 'vitest';
import { isPlainLeftClick, isValidPairId, pairPath, pairTitle, parseLocation, tabPath } from './routes.js';

describe('isPlainLeftClick', () => {
    it('accepts a plain primary click', () => {
        expect(isPlainLeftClick({ button: 0 })).toBe(true);
        expect(isPlainLeftClick({})).toBe(true);
    });

    it('rejects modified, middle, and missing events', () => {
        expect(isPlainLeftClick({ button: 0, ctrlKey: true })).toBe(false);
        expect(isPlainLeftClick({ button: 0, metaKey: true })).toBe(false);
        expect(isPlainLeftClick({ button: 0, shiftKey: true })).toBe(false);
        expect(isPlainLeftClick({ button: 0, altKey: true })).toBe(false);
        expect(isPlainLeftClick({ button: 1 })).toBe(false);
        expect(isPlainLeftClick(null)).toBe(false);
    });
});

describe('parseLocation', () => {
    it('maps tab paths to tabs', () => {
        expect(parseLocation('/')).toEqual({ tab: 'home', pairId: null });
        expect(parseLocation('/browse')).toEqual({ tab: 'explorer', pairId: null });
        expect(parseLocation('/browse/')).toEqual({ tab: 'explorer', pairId: null });
        expect(parseLocation('/create')).toEqual({ tab: 'single', pairId: null });
        expect(parseLocation('/suggest')).toEqual({ tab: 'double', pairId: null });
        expect(parseLocation('/admin/upload')).toEqual({ tab: 'upload', pairId: null });
        expect(parseLocation('/admin/visualize')).toEqual({ tab: 'visualize', pairId: null });
        expect(parseLocation('/admin/moderation')).toEqual({ tab: 'moderation', pairId: null });
    });

    it('extracts pair ids', () => {
        expect(parseLocation('/pair/abc_123-X')).toEqual({ tab: 'home', pairId: 'abc_123-X' });
        expect(parseLocation('/pair/abc/')).toEqual({ tab: 'home', pairId: 'abc' });
    });

    it('rejects malformed pair ids and unknown paths', () => {
        expect(parseLocation('/pair/')).toEqual({ tab: 'home', pairId: null });
        expect(parseLocation('/pair/a/b')).toEqual({ tab: 'home', pairId: null });
        expect(parseLocation('/pair/%E0%A4%A')).toEqual({ tab: 'home', pairId: null });
        expect(parseLocation('/pair/a%2Fb')).toEqual({ tab: 'home', pairId: null });
        expect(parseLocation('/nope')).toEqual({ tab: 'home', pairId: null });
        expect(parseLocation(undefined)).toEqual({ tab: 'home', pairId: null });
    });
});

describe('path builders', () => {
    it('round-trips through parseLocation', () => {
        for (const tab of ['home', 'explorer', 'single', 'double', 'upload', 'visualize']) {
            expect(parseLocation(tabPath(tab)).tab).toBe(tab);
        }
        expect(parseLocation(pairPath('p_1')).pairId).toBe('p_1');
    });

    it('validates pair ids', () => {
        expect(isValidPairId('abc-1_2')).toBe(true);
        expect(isValidPairId('')).toBe(false);
        expect(isValidPairId('a b')).toBe(false);
        expect(isValidPairId('x'.repeat(129))).toBe(false);
    });
});

describe('pairTitle', () => {
    it('names single and two-person matches', () => {
        expect(pairTitle({ celebrityName: 'Ana' })).toBe('Ana | Doppelverse');
        expect(pairTitle({ matchType: 'user_suggested', celebrityName: 'Ana', candidateName: 'Bo' })).toBe('Ana vs. Bo | Doppelverse');
    });
});
