const TARGET_TYPES = ["pair", "comment"];
// What each admin action does to the reports it closes.
const ACTION_STATUS = { dismiss: "dismissed", remove: "resolved" };
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const REPORT_ID_PATTERN = /^[A-Za-z0-9_-]{1,400}$/;
const MAX_NOTE_LENGTH = 500;

function parseModerationRequest(data) {
  const { reportId, action, note } = data || {};
  if (typeof reportId !== "string" || !REPORT_ID_PATTERN.test(reportId)) {
    return { ok: false, message: "A valid report id is required." };
  }
  if (!Object.hasOwn(ACTION_STATUS, action)) {
    return { ok: false, message: "Choose dismiss or remove." };
  }
  if (note !== undefined && (typeof note !== "string" || note.length > MAX_NOTE_LENGTH)) {
    return { ok: false, message: `The note must be text of at most ${MAX_NOTE_LENGTH} characters.` };
  }
  return { ok: true, reportId, action, note: (note || "").trim() };
}

// Reports are validated by the Firestore rules, but the Admin SDK skips the rules, so re-check before building paths.
function isActionableReport(report) {
  return Boolean(report)
    && TARGET_TYPES.includes(report.targetType)
    && typeof report.targetId === "string"
    && ID_PATTERN.test(report.targetId);
}

function reportResolution(action, uid, note, timestamp) {
  return {
    status: ACTION_STATUS[action],
    resolution: action,
    resolutionNote: note || null,
    reviewedBy: uid,
    reviewedAt: timestamp,
    updatedBy: uid,
    updatedAt: timestamp,
  };
}

// Dot paths keep the other moderation fields untouched.
function removedPairModeration(uid, reason, timestamp) {
  return {
    "moderation.status": "removed",
    "moderation.reviewedBy": uid,
    "moderation.reviewedAt": timestamp,
    "moderation.reason": reason || null,
  };
}

// Only user-uploaded match files may be deleted on moderation takedown.
const SAFE_MATCH_STORAGE_PATH = /^matches\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/;

function isSafeMatchStoragePath(path) {
  return typeof path === "string"
    && SAFE_MATCH_STORAGE_PATH.test(path)
    && !path.includes("..");
}

function storagePathFromDownloadUrl(url) {
  if (typeof url !== "string" || !url.startsWith("https://")) return null;
  try {
    const parsed = new URL(url);
    let candidate = null;
    if (parsed.hostname === "firebasestorage.googleapis.com") {
      const match = parsed.pathname.match(/^\/v0\/b\/[^/]+\/o\/(.+)$/);
      if (match) candidate = decodeURIComponent(match[1]);
    } else if (parsed.hostname === "storage.googleapis.com") {
      const parts = parsed.pathname.replace(/^\/+/, "").split("/");
      if (parts.length >= 2) candidate = decodeURIComponent(parts.slice(1).join("/"));
    }
    return isSafeMatchStoragePath(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function collectPairStoragePaths({ legacyData = null, pairData = null, photoDocs = [] } = {}) {
  const paths = new Set();
  const addPath = (value) => {
    if (isSafeMatchStoragePath(value)) paths.add(value);
  };
  const addUrl = (value) => {
    const extracted = storagePathFromDownloadUrl(value);
    if (extracted) paths.add(extracted);
  };

  for (const photo of photoDocs) {
    if (!photo || typeof photo !== "object") continue;
    addPath(photo.storagePath);
    addPath(photo.thumbPath);
    addUrl(photo.url);
    addUrl(photo.thumbUrl);
  }

  if (legacyData && typeof legacyData === "object") {
    addPath(legacyData.userImageStoragePath);
    addPath(legacyData.userImageThumbPath);
    addPath(legacyData.famousImageStoragePath);
    addPath(legacyData.famousImageThumbPath);
    addPath(legacyData.ogImageStoragePath);
    addUrl(legacyData.userImageUrl);
    addUrl(legacyData.userImageThumbUrl);
    addUrl(legacyData.famousImageUrl);
    addUrl(legacyData.famousImageThumbUrl);
    addUrl(legacyData.ogImageUrl);
  }

  if (pairData && typeof pairData === "object") {
    addPath(pairData.ogImageStoragePath);
    addUrl(pairData.ogImageUrl);
  }

  return Array.from(paths);
}

module.exports = {
  TARGET_TYPES,
  ACTION_STATUS,
  parseModerationRequest,
  isActionableReport,
  reportResolution,
  removedPairModeration,
  isSafeMatchStoragePath,
  storagePathFromDownloadUrl,
  collectPairStoragePaths,
};
