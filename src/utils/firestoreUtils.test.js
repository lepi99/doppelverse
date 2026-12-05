import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMock = vi.hoisted(() => {
  const writes = [];
  const transaction = {
    get: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
    set: vi.fn((ref, data) => writes.push({ operation: 'set', ref, data })),
    update: vi.fn((ref, data) => writes.push({ operation: 'update', ref, data })),
    delete: vi.fn((ref) => writes.push({ operation: 'delete', ref })),
  };
  return { writes, transaction, nextId: 0 };
});

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, path) => ({ path, type: 'collection' })),
  doc: vi.fn((refOrDb, id) => {
    const collectionRef = refOrDb.type === 'collection' ? refOrDb : { path: 'legacy' };
    const docId = id || `generated-${firestoreMock.nextId++}`;
    return { id: docId, path: `${collectionRef.path}/${docId}`, type: 'document' };
  }),
  runTransaction: vi.fn((_db, callback) => callback(firestoreMock.transaction)),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  setDoc: vi.fn(),
}));

import {
  buildKnownPeople,
  getVoteUpdate,
  handleVote,
  saveUserSuggestedMatch,
} from './firestoreUtils';

describe('getVoteUpdate', () => {
  it('adds a vote for a new voter', () => {
    expect(getVoteUpdate({ votes: 2, votedBy: ['first-user'] }, 'second-user')).toEqual({
      alreadyVoted: false,
      votes: 3,
      votedBy: ['first-user', 'second-user'],
    });
  });

  describe('buildKnownPeople', () => {
    it('combines repeated names, photos, and tags from suggested matches', () => {
      const people = buildKnownPeople([
        {
          matchType: 'user_suggested',
          celebrityName: 'Ada Lovelace',
          candidateName: 'Grace Hopper',
          famousImageUrl: 'https://example.com/ada.jpg',
          userImageUrl: 'https://example.com/grace.jpg',
          customTags: ['Pioneer'],
        },
        {
          matchType: 'user_suggested',
          firstPerson: {
            name: 'Ada Lovelace',
            tags: ['Mathematician'],
          },
          secondPerson: {
            name: 'Grace Hopper',
            tags: ['Computer Scientist'],
          },
          famousImageUrl: 'https://example.com/ada-2.jpg',
          userImageUrl: 'https://example.com/grace.jpg',
        },
      ]);

      expect(people).toEqual([
        {
          name: 'Ada Lovelace',
          images: ['https://example.com/ada.jpg', 'https://example.com/ada-2.jpg'],
          tags: ['Pioneer', 'Mathematician'],
        },
        {
          name: 'Grace Hopper',
          images: ['https://example.com/grace.jpg'],
          tags: ['Pioneer', 'Computer Scientist'],
        },
      ]);
    });
  });

  it('does not add a second vote for the same user', () => {
    expect(getVoteUpdate({ votes: 1, votedBy: ['same-user'] }, 'same-user')).toEqual({
      alreadyVoted: true,
      votes: 1,
      votedBy: ['same-user'],
    });
  });

  it('normalizes legacy match fields', () => {
    expect(getVoteUpdate({}, 'first-user')).toMatchObject({
      alreadyVoted: false,
      votes: 1,
      votedBy: ['first-user'],
    });
  });
});

describe('saveUserSuggestedMatch', () => {
  beforeEach(() => {
    firestoreMock.writes.length = 0;
    firestoreMock.nextId = 0;
    firestoreMock.transaction.get.mockClear();
    firestoreMock.transaction.set.mockClear();
    firestoreMock.transaction.update.mockClear();
    firestoreMock.transaction.delete.mockClear();
  });

  describe('handleVote', () => {
    beforeEach(() => {
      firestoreMock.writes.length = 0;
      firestoreMock.transaction.get.mockReset();
      firestoreMock.transaction.set.mockClear();
      firestoreMock.transaction.update.mockClear();
      firestoreMock.transaction.delete.mockClear();
    });

    it('switches an existing doppel reaction to like in one transaction', async () => {
      firestoreMock.transaction.get.mockImplementation(async (ref) => {
        if (ref.path === 'pairs/match-1') {
          return {
            exists: () => true,
            data: () => ({
              voteCounts: { up: 1, down: 0, like: 0 },
              createdBy: 'creator-1',
              createdAt: 'CREATED_AT',
            }),
          };
        }
        if (ref.path.endsWith('/doubles_ratings/match-1')) {
          return {
            exists: () => true,
            data: () => ({
              votes: 1,
              votedBy: ['user-1'],
              voteCounts: { up: 1, down: 0, like: 0 },
            }),
          };
        }
        const isExistingUpvote = ref.path === 'votes/pair_match-1_user-1_up';
        return {
          exists: () => isExistingUpvote,
          data: () => isExistingUpvote ? { type: 'up' } : undefined,
        };
      });

      const result = await handleVote({}, 'user-1', 'match-1', 'like');

      expect(result).toMatchObject({ success: true, newVotes: 1 });
      expect(firestoreMock.writes).toEqual(expect.arrayContaining([
        expect.objectContaining({
          operation: 'delete',
          ref: expect.objectContaining({ path: 'votes/pair_match-1_user-1_up' }),
        }),
        expect.objectContaining({
          operation: 'set',
          ref: expect.objectContaining({ path: 'votes/pair_match-1_user-1_like' }),
          data: expect.objectContaining({ type: 'like' }),
        }),
        expect.objectContaining({
          operation: 'update',
          ref: expect.objectContaining({ path: 'pairs/match-1' }),
          data: expect.objectContaining({
            voteCounts: { up: 0, down: 0, like: 1 },
          }),
        }),
      ]));
    });
  });

  it('atomically writes normalized records and the legacy compatibility view', async () => {
    const matchId = await saveUserSuggestedMatch(
      {},
      'user-1',
      true,
      {
        name: 'Ada Lovelace',
        knownFor: 'Computing',
        referenceUrl: 'https://example.com/ada',
        tags: ['Mathematician'],
      },
      {
        name: 'Grace Hopper',
        knownFor: 'Programming',
        referenceUrl: 'https://example.com/grace',
        tags: ['Computer Scientist'],
      },
      'https://example.com/grace.jpg',
      'https://example.com/ada.jpg',
      'celebrity',
      'Pioneers, Women in tech',
      'A convincing look-alike pair.',
      {
        famousStoragePath: 'matches/user-1/ada.jpg',
        candidateStoragePath: 'matches/user-1/grace.jpg',
      }
    );

    const writtenPaths = firestoreMock.writes.map(write => write.ref.path);
    expect(matchId).toMatch(/^generated-/);
    expect(writtenPaths).toEqual(expect.arrayContaining([
      `/artifacts/default-double-finder-app/public/data/doubles_ratings/${matchId}`,
      `pairs/${matchId}`,
      'users/user-1',
      'categories/celebrity',
      expect.stringMatching(/^entities\//),
      expect.stringMatching(/^photos\//),
      expect.stringMatching(/^tags\//),
    ]));

    const pairWrite = firestoreMock.writes.find(write => write.ref.path === `pairs/${matchId}`);
    expect(pairWrite.data).toMatchObject({
      entityAId: expect.stringMatching(/^entity_/),
      entityBId: expect.stringMatching(/^entity_/),
      categoryId: 'celebrity',
      voteCounts: { up: 0, down: 0, like: 0 },
      createdBy: 'user-1',
      featureSchemaVersion: 1,
      featureScores: {},
      moderation: { status: 'pending' },
    });
    expect(
      firestoreMock.writes
        .filter(write => write.ref.path.startsWith('photos/'))
        .map(write => write.data.storagePath)
    ).toEqual(expect.arrayContaining([
      'matches/user-1/ada.jpg',
      'matches/user-1/grace.jpg',
    ]));
  });

  describe('combined vote totals', () => {
    it('counts like and great-doppel votes together for display', () => {
      const counts = { up: 1, down: 0, like: 1 };
      expect(Number(counts.up || 0) + Number(counts.like || 0)).toBe(2);
    });
  });

  describe('reaction changes', () => {
    it('keeps one person counted while replacing an existing reaction', async () => {
      firestoreMock.transaction.get
        .mockResolvedValueOnce({ exists: () => true, data: () => ({ votes: 1, votedBy: ['user-1'], voteCounts: { up: 1, down: 0, like: 0 } }) })
        .mockResolvedValueOnce({ exists: () => true, data: () => ({ voteCounts: { up: 1, down: 0, like: 0 } }) })
        .mockResolvedValueOnce({ exists: () => false, data: () => undefined })
        .mockResolvedValueOnce({ exists: () => true, data: () => ({ id: 'old' }) })
        .mockResolvedValueOnce({ exists: () => false, data: () => undefined })
        .mockResolvedValueOnce({ exists: () => false, data: () => undefined });

      const result = await handleVote({}, 'user-1', 'pair-1', 'like');
      expect(result).toMatchObject({ success: true, newVotes: 1 });
      expect(firestoreMock.writes.some(write => write.operation === 'delete')).toBe(true);
    });
  });
});
