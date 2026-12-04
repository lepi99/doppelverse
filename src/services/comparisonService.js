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
};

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
 * Scores a single animal against a human profile.
 * Each weighted category splits its weight evenly across the sub-features the human profile
 * provides; a sub-feature earns its share when any of the human's options matches the animal.
 * Only categories the human profile covers count towards the maximum, so a face described
 * with few features can still reach 100%.
 * @returns {{score: number, maxScore: number, percent: number, matches: Array<{category: string, feature: string, value: string}>}}
 */
function calculateSingleScore(humanProfile, animalProfile) {
  const humanFeatures = humanProfile.features || {};
  const animalFeatures = animalProfile.features || {};
  let score = 0;
  let maxScore = 0;
  const matches = [];

  for (const [category, weight] of Object.entries(SCORE_WEIGHTS)) {
    const humanCategory = humanFeatures[category];
    if (!humanCategory) continue;

    const subFeatures = Object.entries(humanCategory).filter(([, options]) => asList(options).length > 0);
    if (!subFeatures.length) continue;

    maxScore += weight;
    const weightPerSubFeature = weight / subFeatures.length;

    for (const [subFeature, humanOptions] of subFeatures) {
      const shared = findSharedValue(humanOptions, animalFeatures[category]?.[subFeature]);
      if (shared !== null) {
        score += weightPerSubFeature;
        matches.push({ category, feature: subFeature, value: shared });
      }
    }
  }

  return { score, maxScore, percent: maxScore ? Math.round((score / maxScore) * 100) : 0, matches };
}

/**
 * Sorted list of animal matches for a human profile (best first).
 * @param {object} humanProfile - { features: { Category: { Feature: ["Option", ...] } } }
 * @param {Array<object>} allAnimals - Entries from characterization.json.
 * @param {{limit?: number}} [options]
 * @returns {Array<{name: string, type: string, photo?: string, score: number, percent: number, matches: Array}>}
 */
export function getAnimalMatchScores(humanProfile, allAnimals, { limit } = {}) {
  const scored = allAnimals.map((animal) => {
    const { score, percent, matches } = calculateSingleScore(humanProfile, animal);
    return {
      name: animal.name,
      type: animal.type,
      photo: animal.photo,
      photoCredit: animal.photo_credit,
      score,
      percent,
      matches,
    };
  });

  // Highest score first; more matched features, then name, keep ties stable and meaningful.
  scored.sort((a, b) => b.score - a.score || b.matches.length - a.matches.length || a.name.localeCompare(b.name));
  return limit ? scored.slice(0, limit) : scored;
}
