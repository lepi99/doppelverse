import { describe, expect, it } from 'vitest';
import moderation from '../../functions/moderation.js';

const { parseModerationRequest, isActionableReport, reportResolution, removedPairModeration } = moderation;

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
