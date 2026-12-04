export const COLLECTIONS = Object.freeze({
    entities: 'entities',
    photos: 'photos',
    pairs: 'pairs',
    comments: 'comments',
    users: 'users',
    votes: 'votes',
    reports: 'reports',
    categories: 'categories',
    tags: 'tags',
});

export const VOTE_TYPES = Object.freeze(['up', 'down', 'like']);
export const FEATURE_SCHEMA_VERSION = 1;
export const FEATURE_KEYS = Object.freeze([
    'headShape',
    'eyes',
    'nose',
    'cheeks',
    'hair',
    'facialHair',
    'jaw',
    'forehead',
    'mouth',
    'ears',
]);

export function normalizeFeatureScores(value) {
    const scores = value && typeof value === 'object' ? value : {};
    return FEATURE_KEYS.reduce((result, key) => {
        const score = Number(scores[key]);
        if (Number.isFinite(score)) {
            result[key] = Math.min(1, Math.max(0, score));
        }
        return result;
    }, {});
}

export function calculatePairFeatureScores(firstProfile, secondProfile) {
    const first = normalizeFeatureScores(firstProfile);
    const second = normalizeFeatureScores(secondProfile);
    const sharedKeys = FEATURE_KEYS.filter(key => first[key] !== undefined && second[key] !== undefined);
    const featureScores = {};
    sharedKeys.forEach(key => {
        featureScores[key] = Number((1 - Math.abs(first[key] - second[key])).toFixed(4));
    });
    const overall = sharedKeys.length
        ? Number((sharedKeys.reduce((sum, key) => sum + featureScores[key], 0) / sharedKeys.length).toFixed(4))
        : null;
    return { ...featureScores, ...(overall === null ? {} : { overall }) };
}

export const normalizeEntityName = (value) => String(value || '')
    .trim()
    .normalize('NFKC')
    .toLocaleLowerCase();

export function normalizeTags(value) {
    const values = Array.isArray(value) ? value : String(value || '').split(',');
    return [...new Set(values.map(tag => String(tag).trim()).filter(Boolean))];
}

function stableHash(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

function slugify(value) {
    return normalizeEntityName(value)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48) || 'item';
}

export const entityIdForName = (name) => {
    const normalizedName = normalizeEntityName(name);
    return `entity_${slugify(normalizedName)}_${stableHash(normalizedName)}`;
};

export const tagIdForName = (name) => {
    const normalizedName = normalizeEntityName(name);
    return `tag_${slugify(normalizedName)}_${stableHash(normalizedName)}`;
};

export const photoIdFor = (entityId, url) => `photo_${stableHash(`${entityId}\u0000${url}`)}`;

export const voteDocumentId = (targetType, targetId, userId, voteType = 'up') =>
    `${targetType}_${targetId}_${userId}_${voteType}`;

export const newAuditFields = (userId, timestamp) => ({
    createdBy: userId,
    createdAt: timestamp,
    updatedBy: userId,
    updatedAt: timestamp,
});

export const newModerationFields = () => ({
    status: 'pending',
    reviewedBy: null,
    reviewedAt: null,
    reason: null,
});
