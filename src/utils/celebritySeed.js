import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { saveUserSuggestedMatch } from './matchWrites.js';
import { COLLECTIONS, entityIdForName } from './firestoreSchema.js';

const IMMUTABLE_CACHE = 'public,max-age=31536000,immutable';

async function pairExists(db, first, second) {
    const snapshot = await getDocs(query(
        collection(db, COLLECTIONS.pairs),
        where('entityAId', '==', entityIdForName(first.name)),
        where('entityBId', '==', entityIdForName(second.name)),
        limit(1),
    ));
    return !snapshot.empty;
}

async function uploadPhoto(storage, userId, path, blob, metadata) {
    const storageRef = ref(storage, path);
    await uploadBytes(storageRef, blob, {
        contentType: 'image/jpeg',
        cacheControl: IMMUTABLE_CACHE,
        customMetadata: { ownerId: userId, kind: 'seed', ...metadata },
    });
    return getDownloadURL(storageRef);
}

async function fetchBlob(fetchImpl, url) {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`Could not load ${url} (${response.status}). Run "npm run fetch:celebrity-photos" first.`);
    return response.blob();
}

async function uploadPerson({ storage, userId, person, credit, photoBaseUrl, fetchImpl }) {
    const base = `matches/${userId}/seed-${credit.slug}`;
    const [photo, thumb] = await Promise.all([
        fetchBlob(fetchImpl, `${photoBaseUrl}/${credit.slug}.jpg`),
        fetchBlob(fetchImpl, `${photoBaseUrl}/${credit.slug}-thumb.jpg`),
    ]);
    const storagePath = `${base}.jpg`;
    const thumbPath = `${base}-thumb.jpg`;
    const [url, thumbUrl] = await Promise.all([
        uploadPhoto(storage, userId, storagePath, photo),
        uploadPhoto(storage, userId, thumbPath, thumb, { variant: 'thumbnail' }),
    ]);
    return {
        url,
        thumbUrl,
        storagePath,
        thumbPath,
        profile: { name: person.name, knownFor: person.knownFor, referenceUrl: credit.sourceUrl, tags: [] },
    };
}

/**
 * Publishes celebrity pairs (scripts/celebrity-pairs.json) as the signed-in user, using the
 * same saving code and rules as the app. Pairs that already exist are skipped, so it is safe to re-run.
 * @returns {Promise<{created: number, skipped: number}>}
 */
export async function seedCelebrityPairs({
    db, storage, userId, themeId, pairs, credits,
    photoBaseUrl = '/celebrity-photos',
    fetchImpl = fetch,
    onProgress = () => {},
}) {
    if (!userId) throw new Error('Sign in before seeding.');
    let created = 0;
    let skipped = 0;

    for (const pair of pairs) {
        const label = `${pair.first.name} + ${pair.second.name}`;
        if (await pairExists(db, pair.first, pair.second)) {
            skipped += 1;
            onProgress(`Skipped (already exists): ${label}`);
            continue;
        }
        const [first, second] = await Promise.all([pair.first, pair.second].map((person) => uploadPerson({
            storage, userId, person, credit: credits[person.name], photoBaseUrl, fetchImpl,
        })));
        // In the app's model the first person is the "famous" side and the second is the "candidate" side.
        await saveUserSuggestedMatch(
            db, userId, true, first.profile, second.profile, second.url, first.url,
            themeId, pair.tags, pair.description, {
                famous: first.thumbUrl,
                candidate: second.thumbUrl,
                famousStoragePath: first.storagePath,
                famousThumbPath: first.thumbPath,
                candidateStoragePath: second.storagePath,
                candidateThumbPath: second.thumbPath,
            },
        );
        created += 1;
        onProgress(`Published: ${label}`);
    }
    return { created, skipped };
}
