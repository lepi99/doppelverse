// Keep in sync with HIDDEN_STATUSES in functions/siteFiles.js.
const HIDDEN_STATUSES = new Set(['rejected', 'removed', 'hidden']);

export const isHiddenByModeration = (match) => HIDDEN_STATUSES.has(match?.moderation?.status);

/**
 * Drops pairs an admin has taken down. Firestore list queries cannot be filtered by the
 * rules, so every screen that lists pairs applies this to what it fetched.
 */
export const withoutHiddenMatches = (matches) => matches.filter(match => !isHiddenByModeration(match));
