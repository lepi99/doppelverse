const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineBoolean, defineInt, defineString } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const {
  sanitizeFeatureProfile,
  rateLimitDocId,
  nextQuotaCount,
  refundedQuotaCount,
  isRetryableStatus,
  retryDelayMs,
  hasMatchingImageMagicBytes,
} = require("./lib");
const faceVocabulary = require("./faceVocabulary.json");
const { MIN_FEATURES, buildFaceSchema, buildFacePrompt, decodeFaceProfile, countFeatures } = require("./faceProfile");
const { pairIdFromPath, renderPairHtml, renderNotFoundHtml } = require("./pageMeta");
const { MAX_URLS, isHiddenPair, isListablePair, renderSitemap } = require("./siteFiles");
const {
  parseModerationRequest,
  isActionableReport,
  reportResolution,
  removedPairModeration,
  collectPairStoragePaths,
} = require("./moderation");

initializeApp();

const geminiApiKey = defineSecret("GEMINI_API_KEY");
// Turn on once App Check is registered and the web client sends tokens.
const enforceAppCheck = defineBoolean("ENFORCE_APP_CHECK", { default: false });
const dailyLimit = defineInt("FIND_DOPPEL_DAILY_LIMIT", { default: 20 });
// Public origin of the Hosting site; used for canonical URLs and to fetch the app shell.
const siteUrl = defineString("SITE_URL", { default: "https://doppelverse.web.app" });
const APP_ID = "default-double-finder-app";
// Gemini model used for matching; override with the GEMINI_MODEL function parameter.
const geminiModel = defineString("GEMINI_MODEL", { default: "gemini-3.5-flash-lite" });
// Two attempts of up to 25s plus backoff stay inside the 60s callable timeout.
const GEMINI_ATTEMPTS = 2;
const GEMINI_TIMEOUT_MS = 25 * 1000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const THEME_SUBJECTS = {
  celebrity: "a famous global celebrity or iconic public figure",
  football_player: "a professional football (soccer) player",
  politician: "a well-known politician or historical figure",
  cartoon: "a well-known cartoon or animated character",
  meme: "a recognizable internet meme or humorous pop-culture concept",
  "80s_icons": "a 1980s rock star or pop icon",
  fantasy_scifi: "a character from a recognizable fantasy or science-fiction franchise",
  art_history: "a subject from iconic art history or a prominent historical figure",
  elections_pt_2025: "a recognizable figure connected with the Portuguese 2025 elections",
  world_cup_squads: "a player recognizable from Football World Cup squads",
  general: "a famous person or fictional character",
};

function parseGeminiResult(text) {
  try {
    const parsed = JSON.parse(text.replace(/^```json\s*/i, "").replace(/\s*```$/, ""));
    if (typeof parsed.celebrityMatch !== "string" || typeof parsed.analysis !== "string") {
      throw new Error("Missing expected fields");
    }
    const featureProfile = sanitizeFeatureProfile(parsed.featureProfile);
    return {
      celebrityMatch: parsed.celebrityMatch.trim().slice(0, 200),
      analysis: parsed.analysis.trim().slice(0, 2000),
      featureProfile,
      featureModel: geminiModel.value(),
      featureSchemaVersion: 1,
    };
  } catch (error) {
    logger.error("Gemini returned invalid JSON", error);
    throw new HttpsError("internal", "The matching service returned an invalid result.");
  }
}

// Reserves one call from the user's daily quota; the counter doc is only reachable via the Admin SDK.
async function consumeQuota(uid, limit) {
  const db = getFirestore();
  const now = new Date();
  const ref = db.collection("rateLimits").doc(rateLimitDocId(uid, now));
  const used = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = nextQuotaCount(snap.exists ? snap.get("count") : 0, limit);
    if (next === null) {
      return null;
    }
    tx.set(ref, {
      uid,
      count: next,
      updatedAt: FieldValue.serverTimestamp(),
      // Pair with a Firestore TTL policy on `expiresAt` to clean these up automatically.
      expiresAt: Timestamp.fromMillis(now.getTime() + 3 * 24 * 60 * 60 * 1000),
    });
    return next;
  });
  if (used === null) {
    throw new HttpsError("resource-exhausted", "Daily matching limit reached. Try again tomorrow.");
  }
  return { ref, quota: { remaining: Math.max(0, limit - used), limit } };
}

async function refundQuota(ref) {
  try {
    await ref.firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return;
      }
      tx.update(ref, { count: refundedQuotaCount(snap.get("count")) });
    });
  } catch (error) {
    logger.warn("Failed to refund matching quota", error);
  }
}

function requireSignIn(request, message) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", message);
  }
}

function validateImagePayload({ imageBase64, mimeType }) {
  if (typeof imageBase64 !== "string" || !ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new HttpsError("invalid-argument", "Upload a JPEG, PNG, or WebP image.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
    throw new HttpsError("invalid-argument", "The uploaded image is invalid.");
  }
  const estimatedBytes = (imageBase64.length * 3) / 4;
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    throw new HttpsError("invalid-argument", "The uploaded image must be smaller than 8 MB.");
  }
  if (!hasMatchingImageMagicBytes(imageBase64, mimeType)) {
    throw new HttpsError("invalid-argument", "The uploaded image does not match its declared file type.");
  }
}

// Reserves a daily call, runs the work, and gives the call back if the service failed.
// Problems caused by the photo itself (failed-precondition) still count, so they cannot be
// used to make unlimited free Gemini calls.
async function withQuota(uid, work) {
  const { ref: quotaRef, quota } = await consumeQuota(uid, dailyLimit.value());
  try {
    const result = await work();
    return { ...result, quota };
  } catch (error) {
    if (error?.code !== "failed-precondition") {
      await refundQuota(quotaRef);
    }
    throw error;
  }
}

const callableOptions = {
  region: "us-central1",
  secrets: [geminiApiKey],
  timeoutSeconds: 60,
  memory: "256MiB",
  maxInstances: 5,
  enforceAppCheck,
};

exports.findDoppel = onCall(
  callableOptions,
  async (request) => {
    requireSignIn(request, "Sign in before creating a doppel.");

    const { themeId, imageBase64, mimeType } = request.data || {};
    const subject = THEME_SUBJECTS[themeId];
    if (!subject) {
      throw new HttpsError("invalid-argument", "Choose a valid theme.");
    }
    validateImagePayload({ imageBase64, mimeType });

    const prompt = [
      `Compare the supplied face with ${subject}.`,
      "Choose one recognizable match and briefly explain the visual resemblance.",
      "Do not infer identity, ethnicity, age, health, or other sensitive attributes of the uploaded person.",
      "Analyze only visible shape characteristics of the supplied image.",
      "Return only JSON with celebrityMatch and analysis strings plus featureProfile.",
      'featureProfile must contain zero-to-one numeric values for these visible categories: headShape, eyes, nose, cheeks, hair, facialHair, jaw, forehead, mouth, and ears.',
    ].join(" ");

    return withQuota(request.auth.uid, async () => {
      const text = await callGemini({
        prompt,
        imageBase64,
        mimeType,
        generationConfig: { responseMimeType: "application/json" },
      });
      return parseGeminiResult(text);
    });
  },
);

const faceSchema = buildFaceSchema(faceVocabulary);
const facePrompt = buildFacePrompt();

// Describes the visible facial structure in the shared vocabulary (characterization_map.json);
// the browser then scores it against the animal profiles.
exports.describeFace = onCall(
  callableOptions,
  async (request) => {
    requireSignIn(request, "Sign in before finding an animal look-alike.");

    const { imageBase64, mimeType } = request.data || {};
    validateImagePayload({ imageBase64, mimeType });

    return withQuota(request.auth.uid, async () => {
      const text = await callGemini({
        prompt: facePrompt,
        imageBase64,
        mimeType,
        generationConfig: { responseMimeType: "application/json", responseSchema: faceSchema.responseSchema },
      });

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        logger.error("Gemini returned invalid face JSON", error);
        throw new HttpsError("internal", "The matching service returned an invalid result.");
      }

      if (parsed.faceVisible === false) {
        throw new HttpsError("failed-precondition", "We couldn't find a clear face in that photo. Try a well-lit, front-facing photo.");
      }
      const profile = decodeFaceProfile(parsed, faceSchema.keyMap);
      if (countFeatures(profile) < MIN_FEATURES) {
        throw new HttpsError("failed-precondition", "We couldn't read enough facial features from that photo. Try a clearer, front-facing photo.");
      }
      return { profile, featureModel: geminiModel.value(), featureSchemaVersion: 1 };
    });
  },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One HTTP attempt with a timeout; returns null for timeouts and network errors so the caller can retry.
async function postToGemini(url, body) {
  try {
    return await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiApiKey.value(),
      },
      body,
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });
  } catch (error) {
    logger.warn("Gemini request did not complete", { name: error?.name, message: error?.message });
    return null;
  }
}

// Sends the photo and prompt to Gemini and returns the text of the first answer.
// Timeouts, network errors, 429s, and 5xx responses are retried once with backoff.
// GEMINI_API_BASE_URL exists only so tests can point this at a local fake; leave it unset in production.
async function callGemini({ prompt, imageBase64, mimeType, generationConfig }) {
  const baseUrl = process.env.GEMINI_API_BASE_URL || "https://generativelanguage.googleapis.com";
  const url = `${baseUrl}/v1beta/models/${geminiModel.value()}:generateContent`;
  const body = JSON.stringify({
    contents: [{
      role: "user",
      parts: [
        { text: prompt },
        { inlineData: { data: imageBase64, mimeType } },
      ],
    }],
    generationConfig,
  });

  let response = null;
  for (let attempt = 0; attempt < GEMINI_ATTEMPTS; attempt += 1) {
    response = await postToGemini(url, body);
    if (response?.ok || (response && !isRetryableStatus(response.status))) {
      break;
    }
    if (attempt < GEMINI_ATTEMPTS - 1) {
      await sleep(retryDelayMs(attempt));
    }
  }

  if (!response) {
    throw new HttpsError("unavailable", "The matching service timed out. Try again shortly.");
  }
  if (!response.ok) {
    const detail = await response.text();
    logger.error("Gemini request failed", { status: response.status, detail });
    if (response.status === 429) {
      throw new HttpsError("resource-exhausted", "The matching service is busy. Try again shortly.");
    }
    throw new HttpsError("internal", "The matching service is unavailable.");
  }

  const result = await response.json();
  const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    logger.error("Gemini response omitted text", result);
    throw new HttpsError("internal", "The matching service did not return a match.");
  }
  return text;
}

// Admin-only: closes a report and, for "remove", takes the reported content down. Moderation fields are
// written here (Admin SDK) so clients can never hide or restore content themselves.
exports.moderateReport = onCall(
  { region: "us-central1", timeoutSeconds: 30, memory: "256MiB", maxInstances: 2, enforceAppCheck },
  async (request) => {
    requireSignIn(request, "Sign in to moderate reports.");
    if (request.auth.token.admin !== true) {
      throw new HttpsError("permission-denied", "Only admins can moderate reports.");
    }
    const parsed = parseModerationRequest(request.data);
    if (!parsed.ok) {
      throw new HttpsError("invalid-argument", parsed.message);
    }

    const { reportId, action, note } = parsed;
    const uid = request.auth.uid;
    const db = getFirestore();
    const reportRef = db.collection("reports").doc(reportId);

    const outcome = await db.runTransaction(async (tx) => {
      const reportSnap = await tx.get(reportRef);
      if (!reportSnap.exists) {
        throw new HttpsError("not-found", "That report no longer exists.");
      }
      const report = reportSnap.data();
      if (report.status !== "open") {
        throw new HttpsError("failed-precondition", "That report was already handled.");
      }
      if (!isActionableReport(report)) {
        throw new HttpsError("failed-precondition", "That report has an unsupported target.");
      }

      // All reads come before any write. Removing content also closes every other open report about it.
      const reports = [reportRef];
      let targetWrites = [];
      let legacyData = null;
      let pairData = null;
      let photoDocs = [];
      let photoIds = [];

      if (action === "remove") {
        const siblings = await tx.get(
          db.collection("reports")
            .where("targetType", "==", report.targetType)
            .where("targetId", "==", report.targetId)
            .where("status", "==", "open"),
        );
        siblings.docs.filter((item) => item.id !== reportId).forEach((item) => reports.push(item.ref));

        if (report.targetType === "pair") {
          const legacyRef = db.doc(`artifacts/${APP_ID}/public/data/doubles_ratings/${report.targetId}`);
          const pairRef = db.collection("pairs").doc(report.targetId);
          const [legacySnap, pairSnap] = await Promise.all([tx.get(legacyRef), tx.get(pairRef)]);
          legacyData = legacySnap.exists ? legacySnap.data() : null;
          pairData = pairSnap.exists ? pairSnap.data() : null;

          photoIds = [...new Set([pairData?.photoAId, pairData?.photoBId, legacyData?.inputPhotoId].filter(Boolean))];
          const photoRefs = photoIds.map((id) => db.collection("photos").doc(id));
          const photoSnaps = photoRefs.length ? await Promise.all(photoRefs.map((ref) => tx.get(ref))) : [];
          photoDocs = photoSnaps
            .filter((snap) => snap.exists)
            .map((snap) => ({ id: snap.id, ...snap.data() }));

          const modFields = removedPairModeration(uid, report.reason, FieldValue.serverTimestamp());
          if (legacySnap.exists) {
            targetWrites.push({ ref: legacyRef, data: modFields });
          }
          if (pairSnap.exists) {
            targetWrites.push({ ref: pairRef, data: { ...modFields, isVisible: false } });
          }
          photoSnaps.forEach((snap, index) => {
            if (snap.exists && snap.data()?.pairId === report.targetId) {
              targetWrites.push({ ref: photoRefs[index], data: { ...modFields, isVisible: false } });
            }
          });
        }
      }

      for (const { ref, data } of targetWrites) {
        tx.update(ref, data);
      }
      if (action === "remove" && report.targetType === "comment") {
        tx.delete(db.collection("comments").doc(report.targetId));
      }
      for (const ref of reports) {
        tx.update(ref, reportResolution(action, uid, note, FieldValue.serverTimestamp()));
      }
      return {
        closedCount: reports.length,
        targetType: report.targetType,
        targetId: report.targetId,
        legacyData,
        pairData,
        photoDocs,
      };
    });

    // Clean up Storage objects belonging exclusively to the removed pair (non-fatal).
    let deletedFiles = 0;
    if (action === "remove" && outcome.targetType === "pair") {
      try {
        const sharedPhotoIds = new Set();
        await Promise.all(outcome.photoDocs.map(async (photo) => {
          const [asA, asB] = await Promise.all([
            db.collection("pairs").where("photoAId", "==", photo.id).limit(5).get(),
            db.collection("pairs").where("photoBId", "==", photo.id).limit(5).get(),
          ]);
          const usedElsewhere = [...asA.docs, ...asB.docs].some(
            (item) => item.id !== outcome.targetId && item.data()?.isVisible !== false,
          );
          if (usedElsewhere) sharedPhotoIds.add(photo.id);
        }));

        const unsharedPhotos = outcome.photoDocs.filter((photo) => !sharedPhotoIds.has(photo.id));
        const sharedUrls = new Set(
          outcome.photoDocs
            .filter((photo) => sharedPhotoIds.has(photo.id))
            .flatMap((photo) => [photo.url, photo.thumbUrl].filter(Boolean)),
        );
        const sanitizedLegacy = outcome.legacyData ? { ...outcome.legacyData } : null;
        if (sanitizedLegacy && sharedUrls.size > 0) {
          if (sharedUrls.has(sanitizedLegacy.userImageUrl)) {
            delete sanitizedLegacy.userImageUrl;
            delete sanitizedLegacy.userImageThumbUrl;
            delete sanitizedLegacy.userImageStoragePath;
            delete sanitizedLegacy.userImageThumbPath;
          }
          if (sharedUrls.has(sanitizedLegacy.famousImageUrl)) {
            delete sanitizedLegacy.famousImageUrl;
            delete sanitizedLegacy.famousImageThumbUrl;
            delete sanitizedLegacy.famousImageStoragePath;
            delete sanitizedLegacy.famousImageThumbPath;
          }
        }

        const storagePaths = collectPairStoragePaths({
          legacyData: sanitizedLegacy,
          pairData: outcome.pairData,
          photoDocs: unsharedPhotos,
        });
        if (storagePaths.length > 0) {
          const bucket = getStorage().bucket();
          const results = await Promise.allSettled(
            storagePaths.map((path) => bucket.file(path).delete({ ignoreNotFound: true })),
          );
          deletedFiles = results.filter((res) => res.status === "fulfilled").length;
        }
      } catch (storageError) {
        logger.warn("Storage cleanup after pair removal was incomplete", {
          reportId,
          targetId: outcome.targetId,
          message: storageError?.message,
        });
      }
    }

    logger.info("Report moderated", { reportId, action, closedCount: outcome.closedCount, deletedFiles, by: uid });
    return { closedCount: outcome.closedCount, deletedFiles };
  },
);

// Serves /sitemap.xml: the public tabs plus every listable pair. Hosting caches the
// response, so Firestore is only read once per cache window. (robots.txt is static:
// Cloud Functions always answers 404 for that path.)
exports.sitemap = onRequest(
  { region: "us-central1", memory: "256MiB", maxInstances: 2, timeoutSeconds: 60 },
  async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.set("Allow", "GET, HEAD").status(405).send("Method Not Allowed");
      return;
    }

    try {
      const snapshot = await getFirestore()
        .collection(`artifacts/${APP_ID}/public/data/doubles_ratings`)
        .orderBy("timestamp", "desc")
        .select("timestamp", "moderation.status")
        .limit(MAX_URLS)
        .get();
      const pairs = snapshot.docs
        .filter((item) => isListablePair(item.id, item.data()))
        .map((item) => ({ id: item.id, timestamp: item.get("timestamp") }));

      res.set("Content-Type", "application/xml; charset=utf-8")
        .set("Cache-Control", "public, max-age=3600, s-maxage=21600")
        .send(renderSitemap(siteUrl.value(), pairs));
    } catch (error) {
      logger.error("Failed to render sitemap", error);
      res.status(500).send("Unable to load the sitemap right now.");
    }
  },
);

let cachedShell = { html: null, fetchedAt: 0 };

async function loadAppShell() {
  const now = Date.now();
  if (cachedShell.html && now - cachedShell.fetchedAt < 60 * 1000) {
    return cachedShell.html;
  }
  const response = await fetch(`${siteUrl.value().replace(/\/+$/, "")}/index.html`, {
    signal: AbortSignal.timeout(10 * 1000),
  });
  if (!response.ok) {
    throw new Error(`App shell request failed with ${response.status}`);
  }
  cachedShell = { html: await response.text(), fetchedAt: now };
  return cachedShell.html;
}

// Serves the app shell with pair-specific title and Open Graph tags so shared links
// get previews; the React app then takes over in the browser.
exports.pairPage = onRequest(
  { region: "us-central1", memory: "256MiB", maxInstances: 5, timeoutSeconds: 30 },
  async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.set("Allow", "GET, HEAD").status(405).send("Method Not Allowed");
      return;
    }

    try {
      const shell = await loadAppShell();
      const pairId = pairIdFromPath(req.path);
      const snapshot = pairId
        ? await getFirestore().doc(`artifacts/${APP_ID}/public/data/doubles_ratings/${pairId}`).get()
        : null;

      res.set("Content-Type", "text/html; charset=utf-8");
      if (!snapshot || !snapshot.exists || isHiddenPair(snapshot.data())) {
        res.set("Cache-Control", "public, max-age=60, s-maxage=60").status(404)
          .send(renderNotFoundHtml(shell));
        return;
      }
      res.set("Cache-Control", "public, max-age=300, s-maxage=600")
        .send(renderPairHtml(shell, snapshot.data(), siteUrl.value(), pairId));
    } catch (error) {
      logger.error("Failed to render pair page", error);
      res.status(500).send("Unable to load this page right now.");
    }
  },
);
