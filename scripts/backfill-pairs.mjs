#!/usr/bin/env node
/**
 * Idempotent backfill script: copies any legacy `doubles_ratings` document that does
 * not yet have a corresponding normalized `pairs/{id}` document.
 *
 * Usage:
 *   node scripts/backfill-pairs.mjs          # dry-run (default)
 *   node scripts/backfill-pairs.mjs --write  # commit missing pairs docs
 *
 * Requires Application Default Credentials (e.g. GOOGLE_APPLICATION_CREDENTIALS).
 */
import { pathToFileURL } from 'node:url';
import {
    FEATURE_SCHEMA_VERSION,
    entityIdForName,
    newModerationFields,
    normalizeTags,
    photoIdFor,
    tagIdForName,
} from '../src/utils/firestoreSchema.js';

const APP_ID = 'default-double-finder-app';
const HIDDEN_MODERATION_STATUSES = new Set(['rejected', 'removed', 'hidden']);

/**
 * Pure mapper converting a legacy `doubles_ratings` document into a normalized `pairs` document.
 */
export function buildPairFromLegacyMatch(matchId, legacy, fallbackTimestamp = new Date()) {
    const matchType = legacy.matchType === 'user_suggested' ? 'user_suggested' : 'ai_generated';
    const firstName = String(legacy.firstPerson?.name || legacy.celebrityName || 'Unknown').trim();
    const entityAId = entityIdForName(firstName);
    const secondName = matchType === 'user_suggested'
        ? String(legacy.secondPerson?.name || legacy.candidateName || 'Candidate').trim()
        : '';
    const entityBId = matchType === 'user_suggested' ? entityIdForName(secondName) : null;
    const entityIds = entityBId ? [entityAId, entityBId] : [entityAId];

    const photoAId = matchType === 'user_suggested'
        ? (legacy.famousImageUrl ? photoIdFor(entityAId, legacy.famousImageUrl) : null)
        : (legacy.inputPhotoId || (legacy.userImageUrl ? photoIdFor('unassigned-ai-input', legacy.userImageUrl) : null));
    const photoBId = matchType === 'user_suggested' && legacy.userImageUrl
        ? photoIdFor(entityBId, legacy.userImageUrl)
        : null;

    const totalVotes = Number.isFinite(legacy.votes) && legacy.votes > 0 ? Math.floor(legacy.votes) : 0;
    const rawCounts = legacy.voteCounts && typeof legacy.voteCounts === 'object' ? legacy.voteCounts : null;
    const voteCounts = rawCounts
        ? {
            up: Math.max(0, Number(rawCounts.up || 0)),
            down: Math.max(0, Number(rawCounts.down || 0)),
            like: Math.max(0, Number(rawCounts.like || 0)),
        }
        : { up: totalVotes, down: 0, like: 0 };

    const moderation = legacy.moderation && typeof legacy.moderation === 'object'
        ? legacy.moderation
        : newModerationFields();
    const isVisible = !HIDDEN_MODERATION_STATUSES.has(moderation.status);

    const createdBy = legacy.createdBy || legacy.creatorId || 'legacy-migration';
    const createdAt = legacy.createdAt
        || (Number.isFinite(legacy.timestamp) ? new Date(legacy.timestamp) : fallbackTimestamp);

    return {
        id: matchId,
        entityIds,
        entityAId,
        entityBId,
        photoAId,
        photoBId,
        categoryId: legacy.themeId || 'general',
        tagIds: normalizeTags(legacy.customTags).map(tagIdForName),
        description: String(legacy.analysis || '').trim(),
        featureScores: {},
        featureModel: legacy.featureModel || null,
        featureSchemaVersion: legacy.featureSchemaVersion || FEATURE_SCHEMA_VERSION,
        matchType,
        ...(legacy.ogImageUrl ? { ogImageUrl: legacy.ogImageUrl } : {}),
        ...(legacy.ogImageStoragePath ? { ogImageStoragePath: legacy.ogImageStoragePath } : {}),
        voteCounts,
        isVisible,
        moderation,
        createdBy,
        createdAt,
        updatedBy: legacy.updatedBy || createdBy,
        updatedAt: legacy.updatedAt || createdAt,
    };
}

async function main() {
    const write = process.argv.includes('--write');
    const { initializeApp, applicationDefault } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');

    initializeApp({ credential: applicationDefault() });
    const db = getFirestore();

    const legacySnap = await db.collection(`artifacts/${APP_ID}/public/data/doubles_ratings`).get();
    let scanned = 0;
    let existing = 0;
    let missing = 0;
    let written = 0;

    let batch = db.batch();
    let batchSize = 0;

    for (const docSnap of legacySnap.docs) {
        scanned += 1;
        const pairRef = db.collection('pairs').doc(docSnap.id);
        const pairSnap = await pairRef.get();
        if (pairSnap.exists) {
            existing += 1;
            continue;
        }
        missing += 1;
        if (write) {
            batch.set(pairRef, buildPairFromLegacyMatch(docSnap.id, docSnap.data()));
            batchSize += 1;
            written += 1;
            if (batchSize >= 400) {
                await batch.commit();
                batch = db.batch();
                batchSize = 0;
            }
        }
    }

    if (write && batchSize > 0) {
        await batch.commit();
    }

    console.log(JSON.stringify({ mode: write ? 'write' : 'dry-run', scanned, existing, missing, written }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error) => {
        console.error('Backfill failed:', error);
        process.exit(1);
    });
}
