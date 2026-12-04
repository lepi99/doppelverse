import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, setLogLevel, Timestamp, updateDoc } from 'firebase/firestore';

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

  it('allows a single vote increment but not larger jumps or other fields', async () => {
    await seed(path, match);
    const db = asUser('u2');
    await assertSucceeds(updateDoc(doc(db, path), { votes: 1, voteCounts: { ...noVotes, up: 1 } }));
    await assertFails(updateDoc(doc(db, path), { votes: 1, voteCounts: { ...noVotes, up: 5 } }));
    await assertFails(updateDoc(doc(db, path), { creatorId: 'u2' }));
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
