import { describe, expect, it } from 'vitest';
import {
    VOTE_TYPES,
    calculatePairFeatureScores,
    entityIdForName,
    normalizeEntityName,
    normalizeFeatureScores,
    normalizeTags,
    photoIdFor,
    voteDocumentId,
} from './firestoreSchema';

describe('normalized Firestore identifiers', () => {
    it('deduplicates entity and tag input deterministically', () => {
        expect(normalizeEntityName('  Ada Lovelace  ')).toBe('ada lovelace');
        expect(entityIdForName('Ada Lovelace')).toBe(entityIdForName('ada lovelace'));
        expect(normalizeTags('Pioneer, Mathematician, Pioneer')).toEqual([
            'Pioneer',
            'Mathematician',
        ]);
    });

    it('creates stable photo and vote IDs', () => {
        expect(VOTE_TYPES).toEqual(['up', 'like']);
        expect(photoIdFor('entity-1', 'https://example.com/photo.jpg'))
            .toBe(photoIdFor('entity-1', 'https://example.com/photo.jpg'));
        expect(voteDocumentId('pair', 'pair-1', 'user-1', 'up'))
            .toBe('pair_pair-1_user-1_up');
        expect(voteDocumentId('pair', 'pair-1', 'user-1', 'like'))
            .toBe('pair_pair-1_user-1_like');
    });
});

describe('face feature schema', () => {
    it('normalizes scores into the zero-to-one range', () => {
        expect(normalizeFeatureScores({ eyes: 1.5, nose: -0.2, mouth: '0.75', ignored: 1 }))
            .toEqual({ eyes: 1, nose: 0, mouth: 0.75 });
    });

    it('calculates comparable feature and overall scores', () => {
        expect(calculatePairFeatureScores(
            { eyes: 0.8, nose: 0.25, mouth: 0.5 },
            { eyes: 0.6, nose: 0.75, mouth: 0.5 },
        )).toEqual({
            eyes: 0.8,
            nose: 0.5,
            mouth: 1,
            overall: 0.7667,
        });
    });
});
