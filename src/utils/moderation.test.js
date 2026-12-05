import { describe, expect, it } from 'vitest';
import { isHiddenByModeration, withoutHiddenMatches } from './moderation.js';

describe('isHiddenByModeration', () => {
    it('hides rejected, removed and hidden matches only', () => {
        for (const status of ['rejected', 'removed', 'hidden']) {
            expect(isHiddenByModeration({ moderation: { status } })).toBe(true);
        }
        for (const status of ['pending', 'approved']) {
            expect(isHiddenByModeration({ moderation: { status } })).toBe(false);
        }
        expect(isHiddenByModeration({})).toBe(false);
        expect(isHiddenByModeration(null)).toBe(false);
    });
});

describe('withoutHiddenMatches', () => {
    it('keeps legacy matches without moderation data', () => {
        const matches = [{ id: 'a' }, { id: 'b', moderation: { status: 'removed' } }];
        expect(withoutHiddenMatches(matches)).toEqual([{ id: 'a' }]);
    });
});
