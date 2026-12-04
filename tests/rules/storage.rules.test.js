import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

let env;

const png = (size = 16) => new Uint8Array(size);
const pngMeta = { contentType: 'image/png' };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-doppelverse-storage',
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

const asUser = (uid, claims) => env.authenticatedContext(uid, claims).storage();
const asGuest = () => env.unauthenticatedContext().storage();

describe('matches/{userId}', () => {
  it('lets owners upload valid images', async () => {
    await assertSucceeds(uploadBytes(ref(asUser('u1'), 'matches/u1/a.png'), png(), pngMeta));
  });

  it("blocks writing into another user's folder or when signed out", async () => {
    await assertFails(uploadBytes(ref(asUser('u2'), 'matches/u1/b.png'), png(), pngMeta));
    await assertFails(uploadBytes(ref(asGuest(), 'matches/u1/c.png'), png(), pngMeta));
  });

  it('rejects non-image types and oversized files', async () => {
    await assertFails(uploadBytes(ref(asUser('u1'), 'matches/u1/d.html'), png(), { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(asUser('u1'), 'matches/u1/e.png'), png(8 * 1024 * 1024 + 1), pngMeta));
  });

  it('is publicly readable and owner-deletable', async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      await uploadBytes(ref(context.storage(), 'matches/u1/f.png'), png(), pngMeta);
    });
    await assertSucceeds(getBytes(ref(asGuest(), 'matches/u1/f.png')));
    await assertFails(deleteObject(ref(asUser('u2'), 'matches/u1/f.png')));
    await assertSucceeds(deleteObject(ref(asUser('u1'), 'matches/u1/f.png')));
  });
});

describe('images/{type}', () => {
  it('only lets admins write', async () => {
    await assertFails(uploadBytes(ref(asUser('u1'), 'images/animals/a.png'), png(), pngMeta));
    await assertSucceeds(uploadBytes(ref(asUser('a1', { admin: true }), 'images/animals/a.png'), png(), pngMeta));
  });
});
