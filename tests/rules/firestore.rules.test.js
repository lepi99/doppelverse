import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, setLogLevel, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

let env;

const audit = (uid) => ({
  createdBy: uid,
  updatedBy: uid,
  createdAt: Timestamp.now(),
  updatedAt: Timestamp.now(),
});

const noVotes = { up: 0, down: 0, like: 0 };

beforeAll(async () => {
  setLogLevel('error');
  env = await initializeTestEnvironment({
    projectId: 'demo-doppelverse-firestore',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

beforeEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

const asUser = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
const asGuest = () => env.unauthenticatedContext().firestore();

async function seed(path, data) {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

describe('public reads', () => {
  it('lets anyone read pairs but not write them', async () => {
    await seed('pairs/p1', { id: 'p1', ...audit('u1'), voteCounts: noVotes });
    await assertSucceeds(getDoc(doc(asGuest(), 'pairs/p1')));
    await assertFails(setDoc(doc(asGuest(), 'pairs/p2'), { id: 'p2' }));
  });

  it('requires sign-in to read characters and admin to write them', async () => {
    await seed('characters/c1', { name: 'x' });
    await assertFails(getDoc(doc(asGuest(), 'characters/c1')));
    await assertSucceeds(getDoc(doc(asUser('u1'), 'characters/c1')));
    await assertFails(setDoc(doc(asUser('u1'), 'characters/c2'), { name: 'y' }));
    await assertSucceeds(setDoc(doc(asUser('a1', { admin: true }), 'characters/c2'), { name: 'y' }));
  });
});

describe('rateLimits', () => {
  it('is unreachable from clients, including admins', async () => {
    await seed('rateLimits/findDoppel_u1_2026-12-02', { uid: 'u1', count: 1 });
    for (const db of [asGuest(), asUser('u1'), asUser('a1', { admin: true })]) {
      await assertFails(getDoc(doc(db, 'rateLimits/findDoppel_u1_2026-12-02')));
      await assertFails(setDoc(doc(db, 'rateLimits/findDoppel_u1_2026-12-02'), { uid: 'u1', count: 0 }));
    }
  });
});

describe('entities', () => {
  const entity = (uid) => ({ id: 'e1', normalizedName: 'someone', displayName: 'Someone', ...audit(uid) });

  it('allows creating with a matching audit trail only', async () => {
    await assertSucceeds(setDoc(doc(asUser('u1'), 'entities/e1'), entity('u1')));
    await assertFails(setDoc(doc(asUser('u2'), 'entities/e1'), entity('u1')));
    await assertFails(setDoc(doc(asGuest(), 'entities/e1'), entity('u1')));
  });

  it('blocks changing createdBy on update', async () => {
    await seed('entities/e1', entity('u1'));
    await assertFails(updateDoc(doc(asUser('u2'), 'entities/e1'), {
      createdBy: 'u2',
      updatedBy: 'u2',
      updatedAt: Timestamp.now(),
    }));
  });

  it('only lets admins delete', async () => {
    await seed('entities/e1', entity('u1'));
    await assertFails(deleteDoc(doc(asUser('u1'), 'entities/e1')));
    await assertSucceeds(deleteDoc(doc(asUser('a1', { admin: true }), 'entities/e1')));
  });

  it('requires https:// on non-empty referenceUrl', async () => {
    await assertSucceeds(setDoc(doc(asUser('u1'), 'entities/e-https'), {
      ...entity('u1'), id: 'e-https', referenceUrl: 'https://en.wikipedia.org/wiki/Someone',
    }));
    await assertFails(setDoc(doc(asUser('u1'), 'entities/e-js'), {
      ...entity('u1'), id: 'e-js', referenceUrl: 'javascript:alert(1)',
    }));
    await assertFails(setDoc(doc(asUser('u1'), 'entities/e-http'), {
      ...entity('u1'), id: 'e-http', referenceUrl: 'http://example.com',
    }));
  });

  it('prevents non-owners from overwriting names, existing metadata, or deleting photos/tags', async () => {
    await seed('entities/e1', {
      ...entity('u1'),
      knownFor: 'Actor',
      referenceUrl: 'https://example.com/u1',
      tagIds: ['t1'],
      photoIds: ['ph1'],
      primaryPhotoId: 'ph1',
    });
    const other = asUser('u2');
    const stamp = Timestamp.now();

    // Non-owner cannot rename, overwrite existing knownFor/referenceUrl, or drop existing tags/photos.
    await assertFails(updateDoc(doc(other, 'entities/e1'), { displayName: 'Vandal', updatedBy: 'u2', updatedAt: stamp }));
    await assertFails(updateDoc(doc(other, 'entities/e1'), { knownFor: 'Hijacked', updatedBy: 'u2', updatedAt: stamp }));
    await assertFails(updateDoc(doc(other, 'entities/e1'), { referenceUrl: 'https://evil.example', updatedBy: 'u2', updatedAt: stamp }));
    await assertFails(updateDoc(doc(other, 'entities/e1'), { photoIds: ['ph2'], updatedBy: 'u2', updatedAt: stamp }));

    // Non-owner can append new tags and photos while preserving existing values.
    await assertSucceeds(updateDoc(doc(other, 'entities/e1'), {
      tagIds: ['t1', 't2'],
      photoIds: ['ph1', 'ph2'],
      updatedBy: 'u2',
      updatedAt: stamp,
    }));

    // Owner can still update their own entity fields (with valid https:// URL).
    await assertSucceeds(updateDoc(doc(asUser('u1'), 'entities/e1'), {
      knownFor: 'Actor and director',
      updatedBy: 'u1',
      updatedAt: stamp,
    }));
  });
});

describe('legacy doubles_ratings', () => {
  const path = 'artifacts/app/public/data/doubles_ratings/m1';
  const match = {
    id: 'm1',
    creatorId: 'u1',
    votes: 0,
    votedBy: [],
    voteCounts: noVotes,
  };

  it('requires zero votes and the caller as creator on create', async () => {
    await assertSucceeds(setDoc(doc(asUser('u1'), path), match));
    await assertFails(setDoc(doc(asUser('u2'), `${path}-other`), { ...match, id: 'm1-other' }));
    await assertFails(setDoc(doc(asUser('u1'), `${path}-bad`), { ...match, id: 'm1-bad', votes: 5 }));
  });

  const voteDoc = (type) => ({
    id: `legacyMatch_m1_u2_${type}`,
    userId: 'u2',
    type,
    targetType: 'legacyMatch',
    targetId: 'm1',
    ...audit('u2'),
  });
  const castVote = (db, type, counts, extra = {}) => {
    const batch = writeBatch(db);
    batch.set(doc(db, `votes/legacyMatch_m1_u2_${type}`), voteDoc(type));
    batch.update(doc(db, path), { votes: 1, votedBy: ['u2'], voteCounts: counts, ...extra });
    return batch.commit();
  };

  it('allows one increment backed by the caller\'s own vote doc', async () => {
    await seed(path, match);
    await assertSucceeds(castVote(asUser('u2'), 'up', { ...noVotes, up: 1 }));
  });

  it('rejects counter changes without a vote doc, larger jumps, or other fields', async () => {
    await seed(path, match);
    const db = asUser('u2');
    await assertFails(updateDoc(doc(db, path), { votes: 1, voteCounts: { ...noVotes, up: 1 } }));
    await assertFails(castVote(db, 'up', { ...noVotes, up: 5 }));
    await assertFails(updateDoc(doc(db, path), { creatorId: 'u2' }));
  });

  it('rejects a second increment from a user who already reacted', async () => {
    await seed(path, { ...match, votes: 1, votedBy: ['u2'], voteCounts: { ...noVotes, up: 1 } });
    await seed('votes/legacyMatch_m1_u2_up', voteDoc('up'));
    await assertFails(updateDoc(doc(asUser('u2'), path), { votes: 2, voteCounts: { ...noVotes, up: 2 } }));
  });

  it('lets a user switch reaction without changing the total', async () => {
    await seed(path, { ...match, votes: 1, votedBy: ['u2'], voteCounts: { ...noVotes, up: 1 } });
    await seed('votes/legacyMatch_m1_u2_up', voteDoc('up'));
    const db = asUser('u2');
    const batch = writeBatch(db);
    batch.delete(doc(db, 'votes/legacyMatch_m1_u2_up'));
    batch.set(doc(db, 'votes/legacyMatch_m1_u2_like'), voteDoc('like'));
    batch.update(doc(db, path), { votedBy: [], voteCounts: { ...noVotes, like: 1 } });
    await assertSucceeds(batch.commit());
  });

  it('does not let a voter add other uids to votedBy', async () => {
    await seed(path, match);
    await assertFails(castVote(asUser('u2'), 'up', { ...noVotes, up: 1 }, { votedBy: ['u2', 'u3'] }));
  });

  it('lets a user remove their own vote and decrement the total', async () => {
    await seed(path, { ...match, votes: 1, votedBy: ['u2'], voteCounts: { ...noVotes, up: 1 } });
    await seed('votes/legacyMatch_m1_u2_up', voteDoc('up'));
    const db = asUser('u2');
    const batch = writeBatch(db);
    batch.delete(doc(db, 'votes/legacyMatch_m1_u2_up'));
    batch.update(doc(db, path), { votes: 0, votedBy: [], voteCounts: noVotes });
    await assertSucceeds(batch.commit());
  });
});

describe('pairs voting', () => {
  const pair = { id: 'p1', entityAId: 'a', entityBId: 'b', entityIds: ['a', 'b'], ...audit('u1'), voteCounts: noVotes };
  const reaction = (uid, type) => ({
    id: `pair_p1_${uid}_${type}`,
    userId: uid,
    type,
    targetType: 'pair',
    targetId: 'p1',
    ...audit(uid),
  });
  const bump = (db, counts) => updateDoc(doc(db, 'pairs/p1'), {
    voteCounts: counts,
    updatedBy: 'u2',
    updatedAt: Timestamp.now(),
  });

  it('allows a first reaction backed by the caller\'s vote doc', async () => {
    await seed('pairs/p1', pair);
    const db = asUser('u2');
    const batch = writeBatch(db);
    batch.set(doc(db, 'votes/pair_p1_u2_up'), reaction('u2', 'up'));
    batch.update(doc(db, 'pairs/p1'), { voteCounts: { ...noVotes, up: 1 }, updatedBy: 'u2', updatedAt: Timestamp.now() });
    await assertSucceeds(batch.commit());
  });

  it('rejects counter changes with no vote doc', async () => {
    await seed('pairs/p1', pair);
    await assertFails(bump(asUser('u2'), { ...noVotes, up: 1 }));
  });

  it('rejects repeated increments once the caller has reacted', async () => {
    await seed('pairs/p1', { ...pair, voteCounts: { ...noVotes, up: 1 } });
    await seed('votes/pair_p1_u2_up', reaction('u2', 'up'));
    await assertFails(bump(asUser('u2'), { ...noVotes, up: 2 }));
  });

  it('allows single-entity ai_generated pairs and lets owners delete their own pairs', async () => {
    const aiPair = {
      id: 'ai-1',
      entityAId: 'a',
      entityBId: null,
      entityIds: ['a'],
      matchType: 'ai_generated',
      voteCounts: noVotes,
      ...audit('u1'),
    };
    await assertSucceeds(setDoc(doc(asUser('u1'), 'pairs/ai-1'), aiPair));
    await assertFails(deleteDoc(doc(asUser('u2'), 'pairs/ai-1')));
    await assertSucceeds(deleteDoc(doc(asUser('u1'), 'pairs/ai-1')));
  });

  it('lets a voter remove their own reaction on a pair', async () => {
    await seed('pairs/p1', { ...pair, voteCounts: { ...noVotes, up: 1 } });
    await seed('votes/pair_p1_u2_up', reaction('u2', 'up'));
    const db = asUser('u2');
    const batch = writeBatch(db);
    batch.delete(doc(db, 'votes/pair_p1_u2_up'));
    batch.update(doc(db, 'pairs/p1'), { voteCounts: noVotes, updatedBy: 'u2', updatedAt: Timestamp.now() });
    await assertSucceeds(batch.commit());
  });
});

describe('votes', () => {
  const vote = (uid) => ({
    id: `pair_p1_${uid}_up`,
    userId: uid,
    type: 'up',
    targetType: 'pair',
    targetId: 'p1',
    ...audit(uid),
  });

  it('enforces the deterministic id and ownership', async () => {
    await assertSucceeds(setDoc(doc(asUser('u1'), 'votes/pair_p1_u1_up'), vote('u1')));
    await assertFails(setDoc(doc(asUser('u1'), 'votes/pair_p1_u2_up'), vote('u2')));
    await assertFails(setDoc(doc(asUser('u1'), 'votes/random'), { ...vote('u1'), id: 'random' }));
  });

  it('lets users delete only their own votes', async () => {
    await seed('votes/pair_p1_u1_up', vote('u1'));
    await assertFails(deleteDoc(doc(asUser('u2'), 'votes/pair_p1_u1_up')));
    await assertSucceeds(deleteDoc(doc(asUser('u1'), 'votes/pair_p1_u1_up')));
  });
});

describe('size limits', () => {
  it('rejects oversized comments and entity text', async () => {
    const db = asUser('u1');
    await assertFails(setDoc(doc(db, 'comments/c1'), { id: 'c1', body: 'x'.repeat(2001), ...audit('u1') }));
    await assertSucceeds(setDoc(doc(db, 'comments/c2'), { id: 'c2', body: 'x'.repeat(2000), ...audit('u1') }));
    await assertFails(setDoc(doc(db, 'entities/e1'), {
      id: 'e1', normalizedName: 'someone', knownFor: 'x'.repeat(501), ...audit('u1'),
    }));
  });
});

describe('comments', () => {
  const comment = (uid) => ({ id: 'c1', body: 'hello', ...audit(uid) });

  it('lets only the author edit or delete', async () => {
    await seed('comments/c1', comment('u1'));
    await assertFails(updateDoc(doc(asUser('u2'), 'comments/c1'), {
      body: 'hijack',
      updatedBy: 'u2',
      updatedAt: Timestamp.now(),
    }));
    await assertFails(deleteDoc(doc(asUser('u2'), 'comments/c1')));
    await assertSucceeds(updateDoc(doc(asUser('u1'), 'comments/c1'), {
      body: 'edited',
      updatedBy: 'u1',
      updatedAt: Timestamp.now(),
    }));
    await assertSucceeds(deleteDoc(doc(asUser('u1'), 'comments/c1')));
  });
});

describe('users', () => {
  it('lets users create and edit only their own profile', async () => {
    const profile = { id: 'u1', displayName: 'U', ...audit('u1') };
    await assertSucceeds(setDoc(doc(asUser('u1'), 'users/u1'), profile));
    await assertFails(setDoc(doc(asUser('u2'), 'users/u1'), profile));
  });
});

describe('reports', () => {
  const id = 'pair_p1_u1';
  const report = (overrides = {}) => ({
    id,
    targetType: 'pair',
    targetId: 'p1',
    pairId: 'p1',
    targetLabel: 'A vs. B',
    reason: 'spam',
    details: 'looks fake',
    status: 'open',
    ...audit('u1'),
    ...overrides,
  });

  it('lets a signed-in user file a report about a pair or a comment', async () => {
    await assertSucceeds(setDoc(doc(asUser('u1'), `reports/${id}`), report()));
    await assertSucceeds(setDoc(doc(asUser('u1'), 'reports/comment_c1_u1'), report({
      id: 'comment_c1_u1', targetType: 'comment', targetId: 'c1',
    })));
    await assertFails(setDoc(doc(asGuest(), `reports/${id}`), report()));
  });

  it('requires the deterministic id, a known reason and a valid target', async () => {
    const db = asUser('u1');
    await assertFails(setDoc(doc(db, 'reports/random'), report({ id: 'random' })));
    await assertFails(setDoc(doc(db, `reports/${id}`), report({ reason: 'because' })));
    await assertFails(setDoc(doc(db, `reports/${id}`), report({ targetType: 'photo' })));
    await assertFails(setDoc(doc(db, `reports/${id}`), report({ status: 'resolved' })));
    await assertFails(setDoc(doc(db, `reports/${id}`), report({ extra: 'field' })));
    await assertFails(setDoc(doc(db, `reports/${id}`), report({ details: 'x'.repeat(1001) })));
    await assertFails(setDoc(doc(asUser('u2'), `reports/${id}`), report()));
  });

  it('does not let a user report the same target twice or edit a report', async () => {
    await seed(`reports/${id}`, report());
    await assertFails(setDoc(doc(asUser('u1'), `reports/${id}`), report({ reason: 'other' })));
    await assertFails(updateDoc(doc(asUser('u1'), `reports/${id}`), { status: 'dismissed' }));
    await assertFails(deleteDoc(doc(asUser('u1'), `reports/${id}`)));
  });

  it('only shows a report to its author and admins', async () => {
    await seed(`reports/${id}`, report());
    await assertSucceeds(getDoc(doc(asUser('u1'), `reports/${id}`)));
    await assertFails(getDoc(doc(asUser('u2'), `reports/${id}`)));
    await assertFails(getDoc(doc(asGuest(), `reports/${id}`)));
    await assertSucceeds(getDoc(doc(asUser('a1', { admin: true }), `reports/${id}`)));
  });

  it('lets admins close a report', async () => {
    await seed(`reports/${id}`, report());
    await assertSucceeds(updateDoc(doc(asUser('a1', { admin: true }), `reports/${id}`), { status: 'dismissed' }));
  });
});
