// Gemini "describe this face" support: builds the structured-output schema and prompt from the
// shared vocabulary, and turns the model's answer into a clean profile (only known values).
const MAX_VALUES_PER_FEATURE = 2;
const MIN_FEATURES = 5;

/**
 * @param {Record<string, Record<string, string[]>>} vocabulary Category -> feature -> allowed values.
 * Property keys in the schema are positional (c0, f0, ...) so unusual labels such as
 * "Ears (hears)" or "Face/Head Shape" can never trip schema validation; labels live in descriptions.
 */
function buildFaceSchema(vocabulary) {
  const categories = Object.entries(vocabulary);
  const properties = {};
  const keyMap = {};

  categories.forEach(([category, features], categoryIndex) => {
    const categoryKey = `c${categoryIndex}`;
    const featureProperties = {};
    keyMap[categoryKey] = { name: category, features: {} };

    Object.entries(features).forEach(([feature, values], featureIndex) => {
      const featureKey = `f${featureIndex}`;
      keyMap[categoryKey].features[featureKey] = { name: feature, values };
      featureProperties[featureKey] = {
        type: "ARRAY",
        description: `${category} - ${feature}. Choose from the allowed values; leave empty if not clearly visible.`,
        items: { type: "STRING", enum: values },
      };
    });

    properties[categoryKey] = {
      type: "OBJECT",
      description: category,
      properties: featureProperties,
    };
  });

  const responseSchema = {
    type: "OBJECT",
    properties: {
      faceVisible: {
        type: "BOOLEAN",
        description: "True only if a clear, human face is visible in the photo.",
      },
      features: { type: "OBJECT", properties },
    },
    required: ["faceVisible"],
  };

  return { responseSchema, keyMap };
}

function buildFacePrompt() {
  return [
    "Describe the visible facial structure of the person in this photo using only the allowed values in the response schema.",
    "Set faceVisible to false, and leave features empty, if no clear human face is visible.",
    "For each feature choose the value that best describes what you can see; give two values only when the feature is genuinely mixed.",
    "Leave a feature empty when it cannot be judged from the photo (for example teeth when the mouth is closed, or ears covered by hair).",
    "Describe only visible shapes and proportions. Do not identify the person, and do not infer ethnicity, age, gender, health, or any other sensitive attribute.",
  ].join(" ");
}

/**
 * Converts the model's positional answer into { Category: { Feature: [values] } }, keeping only
 * known categories/features and values that exactly match the vocabulary.
 */
function decodeFaceProfile(raw, keyMap) {
  const profile = {};
  const source = raw && typeof raw === "object" ? raw.features : null;
  if (!source || typeof source !== "object") {
    return profile;
  }

  for (const [categoryKey, category] of Object.entries(keyMap)) {
    const categoryAnswer = source[categoryKey];
    if (!categoryAnswer || typeof categoryAnswer !== "object") continue;

    for (const [featureKey, feature] of Object.entries(category.features)) {
      const answer = categoryAnswer[featureKey];
      if (!Array.isArray(answer)) continue;

      const values = [...new Set(answer.filter((value) => typeof value === "string" && feature.values.includes(value)))]
        .slice(0, MAX_VALUES_PER_FEATURE);
      if (!values.length) continue;

      profile[category.name] = profile[category.name] || {};
      profile[category.name][feature.name] = values;
    }
  }
  return profile;
}

function countFeatures(profile) {
  return Object.values(profile).reduce((total, features) => total + Object.keys(features).length, 0);
}

module.exports = { MIN_FEATURES, MAX_VALUES_PER_FEATURE, buildFaceSchema, buildFacePrompt, decodeFaceProfile, countFeatures };
