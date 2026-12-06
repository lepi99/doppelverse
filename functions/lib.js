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

// Verifies the decoded base64 header matches the claimed JPEG, PNG, or WebP mime type.
function hasMatchingImageMagicBytes(base64, mimeType) {
  if (typeof base64 !== "string" || base64.length < 16) return false;
  const header = Buffer.from(base64.slice(0, 16), "base64");
  if (mimeType === "image/jpeg") {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return header.length >= 8
      && header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47
      && header[4] === 0x0d && header[5] === 0x0a && header[6] === 0x1a && header[7] === 0x0a;
  }
  if (mimeType === "image/webp") {
    return header.length >= 12
      && header.subarray(0, 4).toString("ascii") === "RIFF"
      && header.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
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
  hasMatchingImageMagicBytes,
};
