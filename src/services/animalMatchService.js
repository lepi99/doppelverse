import { httpsCallable } from 'firebase/functions';
import { fileToGenerativePart } from '../utils/apiUtils.js';
import { AI_IMAGE_MAX_DIMENSION, resizeImage } from '../utils/imageUtils.js';
import { getAnimalMatchScores } from './comparisonService.js';

export const ANIMAL_THEME_ID = 'animals';
export const PEOPLE_THEME_ID = 'known-people';
export const CARTOON_THEME_ID = 'cartoons';
export const STATUE_THEME_ID = 'statues';
export const PAINTING_THEME_ID = 'paintings';
export const HISTORIC_THEME_ID = 'historic-figures';
export const TOP_MATCH_COUNT = 5;

const requests = new Map();
let profileCache = new WeakMap();

function loadProfiles(url, label, fetchImpl) {
    if (!requests.has(url)) {
        const request = fetchImpl(url)
            .then((response) => {
                if (!response.ok) throw new Error(`Could not load ${label} data (${response.status}).`);
                return response.json();
            })
            .catch((error) => {
                requests.delete(url); // let the next attempt retry
                throw error;
            });
        requests.set(url, request);
    }
    return requests.get(url);
}

/** Loads the animal profiles once; they are static files, so the browser cache does the rest. */
export function loadAnimals(fetchImpl = fetch) {
    return loadProfiles('/characterization.json', 'animal', fetchImpl);
}

/** Loads the known people profiles (same shape as the animals) once. */
export function loadPeople(fetchImpl = fetch) {
    return loadProfiles('/humans_characterization.json', 'people', fetchImpl);
}

/** Loads the public-domain cartoon profiles (same shape as the animals) once. */
export function loadCartoons(fetchImpl = fetch) {
    return loadProfiles('/cartoons_characterization.json', 'cartoon', fetchImpl);
}

/** Loads the famous statue profiles (same shape as the animals) once. */
export function loadStatues(fetchImpl = fetch) {
    return loadProfiles('/statues_characterization.json', 'statue', fetchImpl);
}

/** Loads the famous painting profiles (same shape as the animals) once. */
export function loadPaintings(fetchImpl = fetch) {
    return loadProfiles('/paintings_characterization.json', 'painting', fetchImpl);
}

/** Loads the historic figure profiles (died 70+ years ago; same shape as the animals) once. */
export function loadHistoricFigures(fetchImpl = fetch) {
    return loadProfiles('/historic_figures_characterization.json', 'historic figure', fetchImpl);
}

export function resetProfileCache() {
    profileCache = new WeakMap();
}

export function resetAnimalsCache() {
    requests.clear();
    resetProfileCache();
}

export function hasCachedFaceProfile(file) {
    return Boolean(file && profileCache.has(file));
}

function describeFaceEntryForFile(functions, file) {
    if (!profileCache.has(file)) {
        const request = (async () => {
            const aiImage = await resizeImage(file, { maxDimension: AI_IMAGE_MAX_DIMENSION });
            const imagePart = await fileToGenerativePart(aiImage);
            const describeFace = httpsCallable(functions, 'describeFace');
            const response = await describeFace({
                imageBase64: imagePart.inlineData.data,
                mimeType: imagePart.inlineData.mimeType,
            });
            return {
                profile: response.data.profile,
                quota: response.data.quota || null,
            };
        })().catch((error) => {
            profileCache.delete(file); // let the next attempt retry
            throw error;
        });
        profileCache.set(file, request);
    }
    return profileCache.get(file);
}

/**
 * Calls describeFace once per uploaded File object and caches the resulting facial
 * profile so switching across local categories (animals, cartoons, statues, paintings,
 * historic figures, known people) is instant and consumes no extra Gemini quota.
 */
export function describeFaceForFile(functions, file) {
    return describeFaceEntryForFile(functions, file).then((entry) => entry.profile);
}

/** Ranks animals (or known people) for a face profile ({ Category: { Feature: [values] } }). */
export function topAnimalMatches(profile, animals, limit = TOP_MATCH_COUNT) {
    return getAnimalMatchScores({ features: profile }, animals, { limit });
}

/**
 * Photo -> Gemini face description (Cloud Function, cached per file) -> local scoring against the loaded profiles.
 * Nothing is uploaded to storage or saved; the result only lives in the page.
 */
async function findProfileMatches(functions, file, loadCandidates) {
    const [{ profile, quota }, candidates] = await Promise.all([
        describeFaceEntryForFile(functions, file),
        loadCandidates(),
    ]);

    return {
        profile,
        matches: topAnimalMatches(profile, candidates),
        ...(quota ? { quota } : {}),
    };
}

export const findAnimalMatches = (functions, file) => findProfileMatches(functions, file, loadAnimals);

export const findPeopleMatches = (functions, file) => findProfileMatches(functions, file, loadPeople);

export const findCartoonMatches = (functions, file) => findProfileMatches(functions, file, loadCartoons);

export const findStatueMatches = (functions, file) => findProfileMatches(functions, file, loadStatues);

export const findPaintingMatches = (functions, file) => findProfileMatches(functions, file, loadPaintings);

export const findHistoricFigureMatches = (functions, file) => findProfileMatches(functions, file, loadHistoricFigures);
