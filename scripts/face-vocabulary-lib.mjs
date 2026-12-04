import { SCORE_WEIGHTS } from '../src/services/comparisonService.js';

/** Picks the scored categories out of the full characterization map, in scoring order. */
export function buildFaceVocabulary(characterizationMap) {
    const vocabulary = {};
    for (const category of Object.keys(SCORE_WEIGHTS)) {
        if (!characterizationMap[category]) {
            throw new Error(`Scored category "${category}" is missing from characterization_map.json`);
        }
        vocabulary[category] = characterizationMap[category];
    }
    return vocabulary;
}
