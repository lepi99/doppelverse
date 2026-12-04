import { collection } from 'firebase/firestore';
import { COLLECTIONS } from './firestoreSchema.js';

const COLLECTION_NAME = 'doubles_ratings';

/**
 * Gets the public Firestore collection reference.
 * @param {Firestore} db The Firestore instance.
 * @returns {CollectionReference}
 */
export const getCollectionRef = (db) => {
    if (!db) return null;
    const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-double-finder-app';
    const collectionPath = `/artifacts/${appId}/public/data/${COLLECTION_NAME}`;
    return collection(db, collectionPath);
};

export const getNormalizedCollectionRef = (db, collectionName) => {
    if (!db || !Object.values(COLLECTIONS).includes(collectionName)) {
        throw new Error(`Unknown normalized collection: ${collectionName}`);
    }
    return collection(db, collectionName);
};
