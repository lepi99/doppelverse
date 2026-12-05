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

module.exports = {
  TARGET_TYPES,
  ACTION_STATUS,
  parseModerationRequest,
  isActionableReport,
  reportResolution,
  removedPairModeration,
};
