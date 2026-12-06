// Fetches openly licensed Wikimedia Commons photos for animals in public/characterization.json
// that do not yet have an entry in scripts/animal-photo-map.json.
// Downloads originals to assets/animals-original/ and updates scripts/animal-photo-map.json.
// Then run `npm run build:animal-photos` to build 640px copies in public/animal-photos/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE_DIR = 'assets/animals-original';
const MAP_PATH = 'scripts/animal-photo-map.json';
const HEADERS = { 'User-Agent': 'doppelverse-animals/1.0 (https://github.com/lepi99/doppelverse)' };
const FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BAD_TITLE = /(map|range|distribution|cladogram|skeleton|skull|fossil|diagram|icon|logo|flag|coat_of_arms|stamp)/i;

const slugify = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const stripHtml = (html = '') => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const WIKI_OVERRIDES = {
    'Poodle (Standard)': 'Poodle',
    'Chihuahua (Apple Head)': 'Chihuahua (dog breed)',
    'Boxer': 'Boxer (dog breed)',
    'Doberman Pinscher': 'Dobermann',
    'Chinese Crested': 'Chinese Crested Dog',
    'Brussels Griffon': 'Griffon Bruxellois',
    'Serra da Estrela (Estrela Mountain Dog)': 'Estrela Mountain Dog',
    'Pastor Alentejano (Rafeiro do Alentejo)': 'Rafeiro do Alentejo',
    'Persian': 'Persian cat',
    'Siamese': 'Siamese cat',
    'Sphynx': 'Sphynx cat',
    'Bengal': 'Bengal cat',
    'Dolphin': 'Common bottlenose dolphin',
    'Humpback Whale': 'Humpback whale',
    'Great White Shark': 'Great white shark',
    'Sea Turtle': 'Green sea turtle',
    'Octopus': 'Common octopus',
    'Jellyfish': 'Chrysaora fuscescens',
    'Sea Lion': 'California sea lion',
    'Walrus': 'Walrus',
    'Orca (Killer Whale)': 'Orca',
    'Manta Ray': 'Giant oceanic manta ray',
    'Pufferfish': 'Tetraodontidae',
    'Anglerfish': 'Humpback anglerfish',
    'Hammerhead Shark': 'Scalloped hammerhead',
    'Sea Otter': 'Sea otter',
    'Manatee': 'West Indian manatee',
    'Gorilla': 'Western gorilla',
    'Orangutan': 'Bornean orangutan',
    'Sloth': 'Brown-throated sloth',
    'Tyrannosaurus Rex': 'Tyrannosaurus',
};

async function getJson(url) {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        const res = await fetch(url, { headers: HEADERS });
        if (res.ok) return res.json();
        if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} for ${url}`);
        await new Promise((r) => setTimeout(r, attempt * 2000));
    }
    throw new Error(`Failed JSON ${url}`);
}

async function getBuffer(url) {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        const res = await fetch(url, { headers: HEADERS });
        if (res.ok) return Buffer.from(await res.arrayBuffer());
        if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} for ${url}`);
        await new Promise((r) => setTimeout(r, attempt * 2500));
    }
    throw new Error(`Failed download ${url}`);
}

async function inspectCommonsFile(fileName, allowFossil = false) {
    const title = fileName.startsWith('File:') ? fileName : `File:${fileName}`;
    if (!allowFossil && BAD_TITLE.test(title)) return null;
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
        + '&iiprop=extmetadata|url|mime|size&iiextmetadatafilter=LicenseShortName|Artist'
        + `&titles=${encodeURIComponent(title)}`,
    );
    const page = Object.values(data.query?.pages || {})[0];
    const info = page?.imageinfo?.[0];
    if (!info) return null;
    if (!ALLOWED_MIMES.has(info.mime)) return null;
    if ((info.width || 0) < 300 || (info.height || 0) < 250) return null;
    const license = info.extmetadata?.LicenseShortName?.value || '';
    if (!FREE_LICENSE.test(license)) return null;
    const canonicalTitle = page.title || title;
    const cleanFile = canonicalTitle.replace(/^File:/, '');
    return {
        fileName: cleanFile,
        author: stripHtml(info.extmetadata?.Artist?.value) || 'Unknown',
        license,
        sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(cleanFile.replace(/ /g, '_')).replace(/%2F/g, '/')}`,
    };
}

async function findWikiLeadImage(wikiTitle, allowFossil) {
    const data = await getJson(
        'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name'
        + `&titles=${encodeURIComponent(wikiTitle)}`,
    );
    const page = Object.values(data.query?.pages || {})[0];
    if (!page?.pageimage) return null;
    return inspectCommonsFile(page.pageimage, allowFossil);
}

async function searchCommonsImage(query, allowFossil) {
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=6'
        + `&srsearch=${encodeURIComponent(`${query} filetype:bitmap`)}`,
    );
    for (const hit of data.query?.search || []) {
        const result = await inspectCommonsFile(hit.title, allowFossil);
        if (result) return result;
    }
    return null;
}

const animals = JSON.parse(readFileSync('public/characterization.json', 'utf8'));
const mapping = JSON.parse(readFileSync(MAP_PATH, 'utf8'));
mkdirSync(SOURCE_DIR, { recursive: true });

let added = 0;
let skipped = 0;

for (const animal of animals) {
    if (mapping[animal.name]) continue;
    const isDino = animal.type === 'Dinosaur';
    const wikiTitle = WIKI_OVERRIDES[animal.name] || animal.name;
    try {
        let found = await findWikiLeadImage(wikiTitle, isDino);
        if (!found) {
            const query = isDino ? `${wikiTitle} dinosaur restoration` : `${wikiTitle} ${animal.type === 'Dog Breed' ? 'dog' : animal.type === 'Cat Breed' ? 'cat' : 'animal'}`;
            found = await searchCommonsImage(query, isDino);
        }
        if (!found) {
            console.warn(`[skip] ${animal.name}: no suitable free Commons image`);
            skipped += 1;
            continue;
        }
        const sourceFile = `commons-${slugify(animal.name)}.jpg`;
        const destPath = `${SOURCE_DIR}/${sourceFile}`;
        if (!existsSync(destPath)) {
            const buf = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(found.fileName)}?width=1000`);
            writeFileSync(destPath, buf);
        }
        mapping[animal.name] = {
            source: sourceFile,
            confidence: 'high',
            credit: `${found.author} (${found.license}) — ${found.sourceUrl}`,
        };
        added += 1;
        console.log(`[ok] ${animal.name} -> ${sourceFile} (${found.license})`);
    } catch (err) {
        console.warn(`[err] ${animal.name}: ${err.message}`);
        skipped += 1;
    }
}

writeFileSync(MAP_PATH, JSON.stringify(mapping, null, 2) + '\n');
console.log(`Added ${added} animal photos (${skipped} skipped). Total mapped: ${Object.keys(mapping).filter((k) => !k.startsWith('_')).length}/${animals.length}`);
