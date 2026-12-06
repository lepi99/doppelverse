import { describe, expect, it } from 'vitest';
import moderation from '../../functions/moderation.js';

const {
    parseModerationRequest,
    isActionableReport,
    reportResolution,
    removedPairModeration,
    isSafeMatchStoragePath,
    storagePathFromDownloadUrl,
    collectPairStoragePaths,
} = moderation;

describe('parseModerationRequest', () => {
    it('accepts a dismiss or remove request and trims the note', () => {
        expect(parseModerationRequest({ reportId: 'pair_p1_u1', action: 'remove', note: '  spam  ' }))
            .toEqual({ ok: true, reportId: 'pair_p1_u1', action: 'remove', note: 'spam' });
        expect(parseModerationRequest({ reportId: 'pair_p1_u1', action: 'dismiss' }).note).toBe('');
    });

    it('rejects bad ids, unknown actions and oversized notes', () => {
        expect(parseModerationRequest(undefined).ok).toBe(false);
        expect(parseModerationRequest({ reportId: 'a/b', action: 'remove' }).ok).toBe(false);
        expect(parseModerationRequest({ reportId: 'r1', action: 'delete' }).ok).toBe(false);
        expect(parseModerationRequest({ reportId: 'r1', action: 'toString' }).ok).toBe(false);
        expect(parseModerationRequest({ reportId: 'r1', action: 'remove', note: 'x'.repeat(501) }).ok).toBe(false);
        expect(parseModerationRequest({ reportId: 'r1', action: 'remove', note: 5 }).ok).toBe(false);
    });
});

describe('isActionableReport', () => {
    it('only allows known targets with plain ids', () => {
        expect(isActionableReport({ targetType: 'pair', targetId: 'p_1' })).toBe(true);
        expect(isActionableReport({ targetType: 'comment', targetId: 'abc123' })).toBe(true);
        expect(isActionableReport({ targetType: 'photo', targetId: 'p_1' })).toBe(false);
        expect(isActionableReport({ targetType: 'pair', targetId: 'a/b' })).toBe(false);
        expect(isActionableReport(null)).toBe(false);
    });
});

describe('moderation updates', () => {
    it('maps actions to report statuses and records the reviewer', () => {
        const stamp = { stamp: true };
        expect(reportResolution('remove', 'a1', 'clear violation', stamp)).toMatchObject({
            status: 'resolved', resolution: 'remove', resolutionNote: 'clear violation', reviewedBy: 'a1', reviewedAt: stamp,
        });
        expect(reportResolution('dismiss', 'a1', '', stamp)).toMatchObject({ status: 'dismissed', resolutionNote: null });
    });

    it('marks a pair removed without replacing the rest of its moderation data', () => {
        expect(removedPairModeration('a1', 'spam', 't')).toEqual({
            'moderation.status': 'removed',
            'moderation.reviewedBy': 'a1',
            'moderation.reviewedAt': 't',
            'moderation.reason': 'spam',
        });
    });
});

describe('Storage takedown path helpers', () => {
    it('accepts only match-scoped Storage paths and rejects traversal or other prefixes', () => {
        expect(isSafeMatchStoragePath('matches/u1/123-photo.jpg')).toBe(true);
        expect(isSafeMatchStoragePath('images/human/123.jpg')).toBe(false);
        expect(isSafeMatchStoragePath('matches/u1/../secret.jpg')).toBe(false);
        expect(isSafeMatchStoragePath('matches/u1/nested/file.jpg')).toBe(false);
        expect(isSafeMatchStoragePath('')).toBe(false);
    });

    it('extracts safe Storage paths from Firebase Storage download URLs', () => {
        expect(storagePathFromDownloadUrl(
            'https://firebasestorage.googleapis.com/v0/b/doppelverse.firebasestorage.app/o/matches%2Fu1%2Fphoto.jpg?alt=media&token=abc',
        )).toBe('matches/u1/photo.jpg');
        expect(storagePathFromDownloadUrl(
            'https://firebasestorage.googleapis.com/v0/b/doppelverse.firebasestorage.app/o/images%2Fhuman%2Fphoto.jpg?alt=media',
        )).toBeNull();
        expect(storagePathFromDownloadUrl('https://upload.wikimedia.org/wikipedia/commons/a.jpg')).toBeNull();
    });

    it('collects unique match paths from photos, legacy fields, and OG images', () => {
        const paths = collectPairStoragePaths({
            legacyData: {
                userImageUrl: 'https://firebasestorage.googleapis.com/v0/b/b/o/matches%2Fu1%2Fu.jpg?alt=media',
                userImageThumbUrl: 'https://firebasestorage.googleapis.com/v0/b/b/o/matches%2Fu1%2Fu-thumb.jpg?alt=media',
                famousImageUrl: 'https://commons.wikimedia.org/wiki/File:External.jpg',
                ogImageStoragePath: 'matches/u1/og.jpg',
            },
            pairData: {
                ogImageStoragePath: 'matches/u1/og.jpg',
            },
            photoDocs: [
                { storagePath: 'matches/u1/u.jpg', thumbPath: 'matches/u1/u-thumb.jpg' },
                { storagePath: 'images/human/ignore-me.jpg' },
            ],
        });
        expect(paths.sort()).toEqual([
            'matches/u1/og.jpg',
            'matches/u1/u-thumb.jpg',
            'matches/u1/u.jpg',
        ]);
    });
});
