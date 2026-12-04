// Writes functions/faceVocabulary.json: the part of public/characterization_map.json that the
// matcher scores (the categories in SCORE_WEIGHTS). Cloud Functions deploy only the functions/
// folder, so the function needs its own copy; tests fail if the copy drifts from the source.
// Usage: npm run sync:vocabulary
import { readFileSync, writeFileSync } from 'node:fs';
import { buildFaceVocabulary } from './face-vocabulary-lib.mjs';

const vocabulary = buildFaceVocabulary(JSON.parse(readFileSync('public/characterization_map.json', 'utf8')));
writeFileSync('functions/faceVocabulary.json', JSON.stringify(vocabulary, null, 2) + '\n');
console.log(`Wrote functions/faceVocabulary.json (${Object.keys(vocabulary).length} categories)`);
