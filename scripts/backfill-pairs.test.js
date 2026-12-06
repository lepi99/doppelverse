import { describe, expect, it } from 'vitest';
import { buildPairFromLegacyMatch } from './backfill-pairs.mjs';

describe('buildPairFromLegacyMatch', () => {
    it('maps a legacy user_suggested match to a normalized pair', () => {
        const pair = buildPairFromLegacyMatch('m1', {
            matchType: 'user_suggested',
            celebrityName: 'Ada Lovelace',
            candidateName: 'Grace Hopper',
            famousImageUrl: 'https://img/ada.jpg',
            userImageUrl: 'https://img/grace.jpg',
            themeId: 'celebrity',
            customTags: ['Pioneer', 'Tech'],
            analysis: 'Same gaze.',
            votes: 7,
            creatorId: 'u1',
            timestamp: 1700000000000,
        });

        expect(pair.id).toBe('m1');
        expect(pair.matchType).toBe('user_suggested');
        expect(pair.entityIds).toEqual([pair.entityAId, pair.entityBId]);
        expect(pair.photoAId).toMatch(/^photo_/);
        expect(pair.photoBId).toMatch(/^photo_/);
        expect(pair.voteCounts).toEqual({ up: 7, down: 0, like: 0 });
        expect(pair.isVisible).toBe(true);
        expect(pair.createdBy).toBe('u1');
    });

    it('maps an ai_generated match and preserves hidden moderation status', () => {
        const pair = buildPairFromLegacyMatch('ai-1', {
            matchType: 'ai_generated',
            celebrityName: 'Keanu Reeves',
            userImageUrl: 'https://img/me.jpg',
            inputPhotoId: 'photo_abc',
            themeId: 'celebrity',
            analysis: 'Similar jawline.',
            votes: 2,
            moderation: { status: 'removed', reason: 'privacy' },
            creatorId: 'u2',
        });

        expect(pair.matchType).toBe('ai_generated');
        expect(pair.entityIds).toEqual([pair.entityAId]);
        expect(pair.entityBId).toBeNull();
        expect(pair.photoAId).toBe('photo_abc');
        expect(pair.photoBId).toBeNull();
        expect(pair.isVisible).toBe(false);
    });
});
