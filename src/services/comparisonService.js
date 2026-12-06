// src/services/comparisonService.js

/**
 * Scoring weights for each facial feature category (higher = matters more).
 * Head shape and eyes are the most important; categories not listed are ignored.
 */
export const SCORE_WEIGHTS = {
  "Face/Head Shape": 30,
  "Eyes": 20,
  "Nose": 20, // Corresponds to Muzzle
  "Cheeks & Cheekbones": 10,
  "Hair": 10, // Corresponds to Fur/Feathers/etc.
  "Facial Hair": 10,
  "Eyelashes": 5,
  "Teeth": 5,
  "Jaw & Chin": 10,
  "Forehead": 5,
  "Mouth": 5,
  "Overall Jaw/Mouth Appearance": 5,
  "Ears (hears)": 5,
  "Expressive Face": 5,
  "Cranio-Facial Angle": 10,
  // Fine facial-geometry categories (scored when present on both profiles;
  // Skin & Facial Texture and Eye Details stay excluded to avoid inferring sensitive attributes).
  "Eyebrows": 10,
  "Lips": 8,
  "Nose Details": 8,
  "Chin Details": 4,
  "Hairline": 5,
};

// Gentle prior used only for ranking so a 1-feature stub cannot outrank a rich multi-category match.
const RANKING_PRIOR_WEIGHT = 25;

// Lowercase, drop parenthetical clarifications ("Long (Egg-shaped)" -> "long"), collapse spaces.
function normalize(value) {
  return String(value).toLowerCase().replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

const asList = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);

/**
 * Finds the shared value between a human's options and an animal's value(s).
 * Matching is exact on normalized text (no substring matching, so "Long" never matches "Oblong").
 * @param {Array<string>} humanOptions - e.g. ["Long", "Oval"]
 * @param {string|Array<string>} animalValue - e.g. "Long (Egg-shaped)" or ["Long", "Narrow"]
 * @returns {string|null} the matching human option, or null
 */
export function findSharedValue(humanOptions, animalValue) {
  const animalValues = new Set(asList(animalValue).map(normalize));
  return asList(humanOptions).find((option) => animalValues.has(normalize(option))) ?? null;
}

/**
 * Measures match quality for a single sub-feature (0 when no overlap, 1 when every listed
 * candidate option matches, softly diluted when a candidate lists many extra unmatched values).
 */
function featureSpecificity(humanOptions, candidateValue) {
  const candidateNormalized = [...new Set(asList(candidateValue).map(normalize).filter(Boolean))];
  if (!candidateNormalized.length) return { shared: null, factor: 0 };

  const humanList = asList(humanOptions);
  const humanSet = new Set(humanList.map(normalize).filter(Boolean));
  const shared = humanList.find((option) => candidateNormalized.includes(normalize(option))) ?? null;
  if (shared === null) return { shared: null, factor: 0 };

  const overlapCount = candidateNormalized.filter((value) => humanSet.has(value)).length;
  // Full 1.0 credit for exact/single-value candidates or complete overlap; softly dilute broad catch-alls.
  const factor = 0.5 + 0.5 * (overlapCount / candidateNormalized.length);
  return { shared, factor };
}

/**
 * Scores a single candidate (animal, statue, painting, person, etc.) against a human profile.
 * Only sub-features provided by BOTH the human and the candidate contribute to maxScore, so
 * datasets that naturally omit categories (such as marble statues lacking hair/eye color) are
 * scored fairly instead of being capped at ~50%. Broad multi-value candidate lists are softly
 * weighted by specificity so exact matches outrank catch-all entries.
 * @returns {{score: number, maxScore: number, rankScore: number, percent: number, matches: Array<{category: string, feature: string, value: string}>}}
 */
function calculateSingleScore(humanProfile, candidateProfile) {
  const humanFeatures = humanProfile.features || {};
  const candidateFeatures = candidateProfile.features || {};
  let score = 0;
  let maxScore = 0;
  const matches = [];

  for (const [category, weight] of Object.entries(SCORE_WEIGHTS)) {
    const humanCategory = humanFeatures[category];
    const candidateCategory = candidateFeatures[category];
    if (!humanCategory || !candidateCategory) continue;

    const comparableSubFeatures = Object.entries(humanCategory).filter(
      ([subFeature, options]) => asList(options).length > 0 && asList(candidateCategory[subFeature]).length > 0,
    );
    if (!comparableSubFeatures.length) continue;

    maxScore += weight;
    const weightPerSubFeature = weight / comparableSubFeatures.length;

    for (const [subFeature, humanOptions] of comparableSubFeatures) {
      const { shared, factor } = featureSpecificity(humanOptions, candidateCategory[subFeature]);
      if (shared !== null) {
        score += weightPerSubFeature * factor;
        matches.push({ category, feature: subFeature, value: shared });
      }
    }
  }

  const ratio = maxScore ? score / maxScore : 0;
  const percent = maxScore ? Math.round(ratio * 100) : 0;
  // Confidence-weighted ratio for ranking: balances match percentage with feature coverage.
  const rankScore = maxScore ? ratio * (maxScore / (maxScore + RANKING_PRIOR_WEIGHT)) : 0;

  return { score, maxScore, rankScore, percent, matches };
}

/**
 * Sorted list of look-alike matches for a human profile (best first).
 * @param {object} humanProfile - { features: { Category: { Feature: ["Option", ...] } } }
 * @param {Array<object>} allCandidates - Entries from a characterization dataset.
 * @param {{limit?: number}} [options]
 * @returns {Array<{name: string, type: string, photo?: string, score: number, percent: number, matches: Array}>}
 */
export function getAnimalMatchScores(humanProfile, allCandidates, { limit } = {}) {
  const scored = allCandidates.map((candidate) => {
    const { score, rankScore, percent, matches } = calculateSingleScore(humanProfile, candidate);
    return {
      name: candidate.name,
      type: candidate.type,
      photo: candidate.photo,
      photoCredit: candidate.photo_credit,
      score,
      rankScore,
      percent,
      matches,
    };
  });

  // Highest confidence-weighted score first; raw score, matched feature count, then name break ties.
  scored.sort((a, b) =>
    (b.rankScore - a.rankScore)
    || (b.score - a.score)
    || (b.matches.length - a.matches.length)
    || a.name.localeCompare(b.name));

  const trimmed = limit ? scored.slice(0, limit) : scored;
  return trimmed.map(({ rankScore: _rankScore, ...item }) => item);
}
