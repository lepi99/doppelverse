import { doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { COLLECTIONS, newAuditFields } from './firestoreSchema.js';
import { getNormalizedCollectionRef } from './firestoreRefs.js';

export const REPORT_REASONS = Object.freeze([
    { value: 'inappropriate', label: 'Inappropriate or explicit' },
    { value: 'harassment', label: 'Harassment or hate' },
    { value: 'privacy', label: 'Shows me or someone else without consent' },
    { value: 'copyright', label: 'Copyright infringement' },
    { value: 'spam', label: 'Spam or misleading' },
    { value: 'other', label: 'Something else' },
]);

export const REPORT_TARGET_TYPES = Object.freeze(['pair', 'comment']);
export const REPORT_DETAILS_MAX = 1000;
export const REPORT_LABEL_MAX = 300;
export const OPEN_REPORTS_LIMIT = 50;

export const reasonLabel = (value) => REPORT_REASONS.find(reason => reason.value === value)?.label || value;

// One report per user and target; a repeat report hits an existing document and is refused by the rules.
export const reportDocumentId = (targetType, targetId, userId) => `${targetType}_${targetId}_${userId}`;

const clip = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Files a report about a pair or a comment.
 * `pairId` is the pair to open for review (the pair itself, or the pair a comment belongs to);
 * `label` is a short description kept so the admin queue still makes sense if the target is deleted.
 */
export async function submitReport(db, userId, { targetType, targetId, pairId, label, reason, details = '' }) {
    if (!db || !userId) throw new Error('Sign in before reporting.');
    if (!REPORT_TARGET_TYPES.includes(targetType) || !targetId) throw new Error('Nothing to report.');
    if (!REPORT_REASONS.some(item => item.value === reason)) throw new Error('Choose a reason.');

    const id = reportDocumentId(targetType, targetId, userId);
    await setDoc(doc(getNormalizedCollectionRef(db, COLLECTIONS.reports), id), {
        id,
        targetType,
        targetId,
        pairId: pairId || targetId,
        targetLabel: clip(label, REPORT_LABEL_MAX),
        reason,
        details: String(details || '').trim().slice(0, REPORT_DETAILS_MAX),
        status: 'open',
        ...newAuditFields(userId, serverTimestamp()),
    });
    return id;
}

/** Newest first, so fresh reports are not buried behind old ones. */
export async function fetchOpenReports(db, maxCount = OPEN_REPORTS_LIMIT) {
    // Needs the (status, createdAt) composite index in firestore.indexes.json.
    const snapshot = await getDocs(query(
        getNormalizedCollectionRef(db, COLLECTIONS.reports),
        where('status', '==', 'open'),
        orderBy('createdAt', 'desc'),
        limit(maxCount)
    ));
    return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}

/** Admin-only; the Cloud Function checks the admin claim and applies the change. */
export async function moderateReport(functions, { reportId, action, note = '' }) {
    const callable = httpsCallable(functions, 'moderateReport');
    const response = await callable({ reportId, action, note });
    return response.data;
}
