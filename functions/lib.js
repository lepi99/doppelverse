const FEATURE_KEYS = [
  "headShape",
  "eyes",
  "nose",
  "cheeks",
  "hair",
  "facialHair",
  "jaw",
  "forehead",
  "mouth",
  "ears",
];

// Keeps only known categories whose value is a finite number between 0 and 1.
function sanitizeFeatureProfile(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const profile = {};
  for (const key of FEATURE_KEYS) {
    const score = value[key];
    if (typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 1) {
      profile[key] = score;
    }
  }
  return profile;
}

function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function rateLimitDocId(uid, now = new Date()) {
  return `findDoppel_${uid}_${utcDay(now)}`;
}

// Runs inside a Firestore transaction: returns the new count, or null when the quota is used up.
function nextQuotaCount(currentCount, limit) {
  const count = Number.isInteger(currentCount) && currentCount > 0 ? currentCount : 0;
  return count >= limit ? null : count + 1;
}

// Gives one call back without ever going below zero (e.g. after the counter doc expired or was reset).
function refundedQuotaCount(currentCount) {
  const count = Number.isInteger(currentCount) && currentCount > 0 ? currentCount : 0;
  return Math.max(0, count - 1);
}

// Overload and server errors are worth one more attempt; client errors are not.
function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function retryDelayMs(attempt) {
  return 500 * 2 ** attempt;
}

module.exports = {
  FEATURE_KEYS,
  sanitizeFeatureProfile,
  utcDay,
  rateLimitDocId,
  nextQuotaCount,
  refundedQuotaCount,
  isRetryableStatus,
  retryDelayMs,
};
