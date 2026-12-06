import { deleteDoc, doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { deleteUploadedImage } from './storageUtils.js';
import {
    COLLECTIONS,
    FEATURE_SCHEMA_VERSION,
    entityIdForName,
    newAuditFields,
    newModerationFields,
    normalizeEntityName,
    normalizeTags,
    normalizeFeatureScores,
    calculatePairFeatureScores,
    photoIdFor,
    tagIdForName,
} from './firestoreSchema.js';
import { getCollectionRef, getNormalizedCollectionRef } from './firestoreRefs.js';
import { THEMES } from './themes.js';

const HTTPS_URL_PATTERN = /^https:\/\/\S+$/i;

function assertOptionalHttpsUrl(url, label) {
    const trimmed = String(url || '').trim();
    if (trimmed && !HTTPS_URL_PATTERN.test(trimmed)) {
        throw new Error(`${label} must start with https://.`);
    }
    return trimmed;
}

/**
 * Saves an AI-generated match to Firestore (both normalized `pairs` and legacy `doubles_ratings`).
 */
export const saveNewMatch = async (db, userId, authReady, matchData) => {
    if (!authReady || !db) throw new Error("Database not ready for saving.");
    if (!userId) throw new Error("Sign in before saving a match.");

    const docRef = doc(getCollectionRef(db));
    const matchId = docRef.id;
    const matchedEntityId = entityIdForName(matchData.celebrityMatch || 'Match');
    const pairRef = doc(getNormalizedCollectionRef(db, COLLECTIONS.pairs), matchId);
    const inputPhotoId = photoIdFor('unassigned-ai-input', matchData.imageUrl);
    const inputPhotoRef = doc(
        getNormalizedCollectionRef(db, COLLECTIONS.photos),
        inputPhotoId
    );

    const createdAt = serverTimestamp();
    const featureProfile = normalizeFeatureScores(matchData.featureProfile);
    const normalizedPair = {
        id: matchId,
        entityIds: [matchedEntityId],
        entityAId: matchedEntityId,
        entityBId: null,
        photoAId: inputPhotoId,
        photoBId: null,
        categoryId: matchData.themeId,
        tagIds: [],
        description: matchData.analysis,
        featureScores: {},
        featureModel: matchData.featureModel || null,
        featureSchemaVersion: FEATURE_SCHEMA_VERSION,
        featuresComparedAt: createdAt,
        matchType: 'ai_generated',
        voteCounts: { up: 0, down: 0, like: 0 },
        isVisible: true,
        moderation: newModerationFields(),
        ...newAuditFields(userId, createdAt),
    };
    const dataToSave = {
        id: matchId,
        pairId: matchId,
        themeId: matchData.themeId,
        themeName: THEMES[matchData.themeId].name,
        celebrityName: matchData.celebrityMatch,
        analysis: matchData.analysis,
        userImageUrl: matchData.imageUrl,
        ...(matchData.thumbUrl ? { userImageThumbUrl: matchData.thumbUrl } : {}),
        ...(matchData.storagePath ? { userImageStoragePath: matchData.storagePath } : {}),
        ...(matchData.thumbPath ? { userImageThumbPath: matchData.thumbPath } : {}),
        matchType: 'ai_generated',
        votes: 0,
        votedBy: [],
        creatorId: userId,
        timestamp: Date.now(),
        inputPhotoId,
        featureProfile,
        featureModel: matchData.featureModel || null,
        featureSchemaVersion: FEATURE_SCHEMA_VERSION,
        ...newAuditFields(userId, createdAt),
        moderation: newModerationFields(),
    };

    await runTransaction(db, async (transaction) => {
        transaction.set(inputPhotoRef, {
            id: inputPhotoId,
            entityId: null,
            pairId: matchId,
            url: matchData.imageUrl,
            ...(matchData.thumbUrl ? { thumbUrl: matchData.thumbUrl } : {}),
            role: 'ai-input',
            storagePath: matchData.storagePath || null,
            thumbPath: matchData.thumbPath || null,
            featureProfile,
            featureEmbedding: Array.isArray(matchData.featureEmbedding)
                ? matchData.featureEmbedding
                : null,
            featureModel: matchData.featureModel || null,
            featureSchemaVersion: FEATURE_SCHEMA_VERSION,
            featuresComputedAt: createdAt,
            isVisible: true,
            moderation: newModerationFields(),
            ...newAuditFields(userId, createdAt),
        });
        transaction.set(pairRef, normalizedPair);
        transaction.set(docRef, dataToSave);
    });
    return matchId;
};

/**
 * Saves a user-suggested match to Firestore.
 */
export const saveUserSuggestedMatch = async (db, userId, authReady, firstPerson, secondPerson, candidateImageUrl, famousImageUrl, themeId, tags, description, thumbnails = {}) => {
    if (!authReady || !db) throw new Error("Database not ready for saving.");
    if (!userId) throw new Error("Sign in before saving a match.");

    const firstName = String(firstPerson?.name || '').trim();
    const secondName = String(secondPerson?.name || '').trim();
    if (!firstName || !secondName || !candidateImageUrl || !famousImageUrl) {
        throw new Error("Both people and their photos are required.");
    }
    assertOptionalHttpsUrl(firstPerson?.referenceUrl, 'First person reference URL');
    assertOptionalHttpsUrl(secondPerson?.referenceUrl, 'Second person reference URL');

    const category = THEMES[themeId];
    if (!category) throw new Error("Choose a valid category.");

    const docRef = doc(getCollectionRef(db));
    const matchId = docRef.id;
    const firstEntityId = entityIdForName(firstName);
    const secondEntityId = entityIdForName(secondName);
    const firstPhotoId = photoIdFor(firstEntityId, famousImageUrl);
    const secondPhotoId = photoIdFor(secondEntityId, candidateImageUrl);
    const tagNames = normalizeTags(tags);
    const firstTagNames = normalizeTags(firstPerson.tags);
    const secondTagNames = normalizeTags(secondPerson.tags);
    const allTagNames = normalizeTags([...tagNames, ...firstTagNames, ...secondTagNames]);
    const auditTimestamp = serverTimestamp();

    const entitiesRef = getNormalizedCollectionRef(db, COLLECTIONS.entities);
    const photosRef = getNormalizedCollectionRef(db, COLLECTIONS.photos);
    const tagsRef = getNormalizedCollectionRef(db, COLLECTIONS.tags);
    const pairRef = doc(getNormalizedCollectionRef(db, COLLECTIONS.pairs), matchId);
    const userRef = doc(getNormalizedCollectionRef(db, COLLECTIONS.users), userId);
    const categoryRef = doc(getNormalizedCollectionRef(db, COLLECTIONS.categories), themeId);
    const firstEntityRef = doc(entitiesRef, firstEntityId);
    const secondEntityRef = doc(entitiesRef, secondEntityId);
    const firstPhotoRef = doc(photosRef, firstPhotoId);
    const secondPhotoRef = doc(photosRef, secondPhotoId);
    const tagRefs = allTagNames.map(name => ({
        name,
        ref: doc(tagsRef, tagIdForName(name)),
    }));

    const entityTagIds = {
        [firstEntityId]: firstTagNames.map(tagIdForName),
        [secondEntityId]: secondTagNames.map(tagIdForName),
    };
    const entityRequests = [
        { ref: firstEntityRef, id: firstEntityId, person: firstPerson, photoId: firstPhotoId },
        { ref: secondEntityRef, id: secondEntityId, person: secondPerson, photoId: secondPhotoId },
    ];

    const normalizedPair = {
        id: matchId,
        entityIds: [firstEntityId, secondEntityId],
        entityAId: firstEntityId,
        entityBId: secondEntityId,
        photoAId: firstPhotoId,
        photoBId: secondPhotoId,
        categoryId: themeId,
        tagIds: tagNames.map(tagIdForName),
        description: description.trim(),
        featureScores: calculatePairFeatureScores(
            firstPerson.featureProfile,
            secondPerson.featureProfile
        ),
        featureModel: firstPerson.featureModel || secondPerson.featureModel || null,
        featureSchemaVersion: FEATURE_SCHEMA_VERSION,
        featuresComparedAt: auditTimestamp,
        matchType: 'user_suggested',
        ...(thumbnails.ogImageUrl ? { ogImageUrl: thumbnails.ogImageUrl } : {}),
        ...(thumbnails.ogImageStoragePath ? { ogImageStoragePath: thumbnails.ogImageStoragePath } : {}),
        voteCounts: { up: 0, down: 0, like: 0 },
        isVisible: true,
        moderation: newModerationFields(),
        ...newAuditFields(userId, auditTimestamp),
    };

    const compatibilityMatch = {
        id: matchId,
        themeId,
        themeName: category.name,
        celebrityName: firstName,
        candidateName: secondName,
        firstPerson,
        secondPerson,
        analysis: description.trim(),
        customTags: tagNames,
        userImageUrl: candidateImageUrl,
        famousImageUrl: famousImageUrl,
        ...(thumbnails.candidate ? { userImageThumbUrl: thumbnails.candidate } : {}),
        ...(thumbnails.famous ? { famousImageThumbUrl: thumbnails.famous } : {}),
        ...(thumbnails.candidateStoragePath ? { userImageStoragePath: thumbnails.candidateStoragePath } : {}),
        ...(thumbnails.candidateThumbPath ? { userImageThumbPath: thumbnails.candidateThumbPath } : {}),
        ...(thumbnails.famousStoragePath ? { famousImageStoragePath: thumbnails.famousStoragePath } : {}),
        ...(thumbnails.famousThumbPath ? { famousImageThumbPath: thumbnails.famousThumbPath } : {}),
        ...(thumbnails.ogImageUrl ? { ogImageUrl: thumbnails.ogImageUrl } : {}),
        ...(thumbnails.ogImageStoragePath ? { ogImageStoragePath: thumbnails.ogImageStoragePath } : {}),
        matchType: 'user_suggested',
        votes: 0,
        votedBy: [],
        creatorId: userId,
        timestamp: Date.now(),
        ...newAuditFields(userId, auditTimestamp),
        moderation: newModerationFields(),
        pairId: matchId,
    };

    await runTransaction(db, async (transaction) => {
        const refsToRead = [
            userRef,
            categoryRef,
            firstEntityRef,
            secondEntityRef,
            firstPhotoRef,
            secondPhotoRef,
            ...tagRefs.map(({ ref }) => ref),
        ];
        const snapshots = await Promise.all(refsToRead.map(ref => transaction.get(ref)));
        const [userSnapshot, categorySnapshot] = snapshots;
        const entitySnapshots = snapshots.slice(2, 4);
        const photoSnapshots = snapshots.slice(4, 6);
        const tagSnapshots = snapshots.slice(6);

        if (!userSnapshot.exists()) {
            transaction.set(userRef, {
                id: userId,
                displayName: '',
                status: 'active',
                ...newAuditFields(userId, auditTimestamp),
            });
        }
        if (!categorySnapshot.exists()) {
            transaction.set(categoryRef, {
                id: themeId,
                name: category.name,
                slug: themeId,
                aiEnabled: category.aiEnabled,
                isActive: true,
                ...newAuditFields(userId, auditTimestamp),
            });
        }

        tagRefs.forEach(({ name, ref }, index) => {
            const tagSnapshot = tagSnapshots[index];
            if (!tagSnapshot.exists()) {
                transaction.set(ref, {
                    id: ref.id,
                    name,
                    slug: normalizeEntityName(name),
                    isActive: true,
                    ...newAuditFields(userId, auditTimestamp),
                });
            }
        });

        const entityDocuments = new Map();
        entityRequests.forEach((request, index) => {
            const entitySnapshot = entitySnapshots[index];
            const existing = entitySnapshot.exists() ? entitySnapshot.data() : {};
            const currentDocument = entityDocuments.get(request.id) || existing;
            const baseTagIds = Array.isArray(currentDocument.tagIds) ? currentDocument.tagIds : [];
            const basePhotoIds = Array.isArray(currentDocument.photoIds) ? currentDocument.photoIds : [];
            const displayName = currentDocument.displayName || String(request.person.name).trim();
            entityDocuments.set(request.id, {
                ...currentDocument,
                id: request.id,
                displayName,
                normalizedName: normalizeEntityName(displayName),
                knownFor: currentDocument.knownFor || String(request.person.knownFor || '').trim(),
                referenceUrl: currentDocument.referenceUrl || String(request.person.referenceUrl || '').trim(),
                tagIds: [...new Set([...baseTagIds, ...(entityTagIds[request.id] || [])])],
                photoIds: [...new Set([...basePhotoIds, request.photoId])],
                primaryPhotoId: currentDocument.primaryPhotoId || request.photoId,
                isActive: currentDocument.isActive !== false,
                moderation: currentDocument.moderation || newModerationFields(),
                ...(entitySnapshot.exists() ? {} : newAuditFields(userId, auditTimestamp)),
                updatedBy: userId,
                updatedAt: auditTimestamp,
            });
        });

        entityDocuments.forEach((data, id) => {
            transaction.set(id === firstEntityId ? firstEntityRef : secondEntityRef, data);
        });

        [
            {
                ref: firstPhotoRef,
                snapshot: photoSnapshots[0],
                id: firstPhotoId,
                entityId: firstEntityId,
                url: famousImageUrl,
                role: 'entityA',
            },
            {
                ref: secondPhotoRef,
                snapshot: photoSnapshots[1],
                id: secondPhotoId,
                entityId: secondEntityId,
                url: candidateImageUrl,
                role: 'entityB',
            },
        ].forEach(({ ref, snapshot, id, entityId, url, role }) => {
            if (!snapshot.exists()) {
                transaction.set(ref, {
                    id,
                    entityId,
                    pairId: matchId,
                    url,
                    role,
                    storagePath: role === 'entityA'
                        ? thumbnails.famousStoragePath || null
                        : thumbnails.candidateStoragePath || null,
                    thumbPath: role === 'entityA'
                        ? thumbnails.famousThumbPath || null
                        : thumbnails.candidateThumbPath || null,
                    featureProfile: normalizeFeatureScores(
                        role === 'entityA'
                            ? firstPerson.featureProfile
                            : secondPerson.featureProfile
                    ),
                    featureEmbedding: Array.isArray(
                        role === 'entityA'
                            ? firstPerson.featureEmbedding
                            : secondPerson.featureEmbedding
                    ) ? (
                        role === 'entityA'
                            ? firstPerson.featureEmbedding
                            : secondPerson.featureEmbedding
                    ) : null,
                    featureModel: (
                        role === 'entityA'
                            ? firstPerson.featureModel
                            : secondPerson.featureModel
                    ) || null,
                    featureSchemaVersion: FEATURE_SCHEMA_VERSION,
                    featuresComputedAt: auditTimestamp,
                    isVisible: true,
                    moderation: newModerationFields(),
                    ...newAuditFields(userId, auditTimestamp),
                });
            }
        });

        transaction.set(pairRef, normalizedPair);
        transaction.set(docRef, compatibilityMatch);
    });

    return matchId;
};

/**
 * Deletes a match created by the signed-in user (legacy `doubles_ratings` doc,
 * matching `pairs` doc if owned, and best-effort cleanup of their uploaded Storage files).
 */
export const deleteUserMatch = async (db, storage, userId, match) => {
    if (!db || !userId || !match?.id) {
        throw new Error('Sign in as the creator to delete this doppel.');
    }
    const legacyRef = doc(getCollectionRef(db), match.id);
    const pairRef = doc(getNormalizedCollectionRef(db, COLLECTIONS.pairs), match.id);

    await deleteDoc(legacyRef);
    try {
        const pairSnap = await getDoc(pairRef);
        if (pairSnap.exists() && pairSnap.data()?.createdBy === userId) {
            await deleteDoc(pairRef);
        }
    } catch (error) {
        console.warn('Skipping normalized pair deletion:', error);
    }

    if (storage) {
        const ownerPrefix = `matches/${userId}/`;
        const paths = [
            match.userImageStoragePath,
            match.userImageThumbPath,
            match.famousImageStoragePath,
            match.famousThumbPath,
            match.famousImageThumbPath,
            match.ogImageStoragePath,
        ].filter((path) => typeof path === 'string' && path.startsWith(ownerPrefix));

        await Promise.allSettled([...new Set(paths)].map((path) => deleteUploadedImage(storage, path)));
    }
};
