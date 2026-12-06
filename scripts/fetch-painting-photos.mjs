// Fetches openly licensed Wikimedia Commons photos for paintings in public/paintings_characterization.json
// that do not yet have a photo. Saves 640px JPEGs under public/paintings/ and updates photo + photo_credit.
// Safe to re-run (skips entries that already have a photo).
// Usage: node scripts/fetch-painting-photos.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const DATA_PATH = 'public/paintings_characterization.json';
const OUTPUT_DIR = 'public/paintings';
const HEADERS = { 'User-Agent': 'doppelverse-paintings/1.0 (https://github.com/lepi99/doppelverse)' };
const FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BAD_TITLE = /(map|plan|floorplan|diagram|icon|logo|flag|coin|stamp|signature|coat_of_arms|museum_exterior|facade|plaque|grave|tomb)/i;

const slugify = (name) => name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);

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

function buildCommonsCreditUrl(canonicalTitle) {
    const cleanFile = canonicalTitle.replace(/^File:/, '').replace(/ /g, '_');
    return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(cleanFile).replace(/%2F/g, '/')}`;
}

async function inspectCommonsFile(fileName, usedCredits) {
    const title = fileName.startsWith('File:') ? fileName : `File:${fileName}`;
    if (BAD_TITLE.test(title)) return null;
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
        + '&iiprop=extmetadata|url|mime|size&iiextmetadatafilter=LicenseShortName'
        + `&titles=${encodeURIComponent(title)}`,
    );
    const page = Object.values(data.query?.pages || {})[0];
    const info = page?.imageinfo?.[0];
    if (!info) return null;
    if (!ALLOWED_MIMES.has(info.mime)) return null;
    if ((info.width || 0) < 280 || (info.height || 0) < 280) return null;
    const license = info.extmetadata?.LicenseShortName?.value || '';
    if (!FREE_LICENSE.test(license)) return null;
    const canonicalTitle = page.title || title;
    const creditUrl = buildCommonsCreditUrl(canonicalTitle);
    if (usedCredits.has(creditUrl)) return null;
    return {
        fileName: canonicalTitle.replace(/^File:/, ''),
        creditUrl,
        license,
    };
}

async function findWikiLeadImage(queryTitle, usedCredits) {
    const direct = await getJson(
        'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name'
        + `&titles=${encodeURIComponent(queryTitle)}`,
    );
    const directPage = Object.values(direct.query?.pages || {})[0];
    if (directPage?.pageimage) {
        const inspected = await inspectCommonsFile(directPage.pageimage, usedCredits);
        if (inspected) return inspected;
    }

    const search = await getJson(
        'https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=3'
        + `&srsearch=${encodeURIComponent(queryTitle)}`,
    );
    for (const hit of search.query?.search || []) {
        const pageData = await getJson(
            'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name'
            + `&titles=${encodeURIComponent(hit.title)}`,
        );
        const p = Object.values(pageData.query?.pages || {})[0];
        if (!p?.pageimage) continue;
        const inspected = await inspectCommonsFile(p.pageimage, usedCredits);
        if (inspected) return inspected;
    }
    return null;
}

async function searchCommonsPainting(query, usedCredits) {
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=6'
        + `&srsearch=${encodeURIComponent(`${query} filetype:bitmap`)}`,
    );
    for (const hit of data.query?.search || []) {
        const inspected = await inspectCommonsFile(hit.title, usedCredits);
        if (inspected) return inspected;
    }
    return null;
}

function parsePaintingQuery(name) {
    const match = name.match(/^([^(]+)\(([^)]+)\)/);
    if (!match) return { title: name.trim(), artist: '' };
    const title = match[1].trim();
    const artistPart = match[2].split(',')[0].trim();
    return { title, artist: artistPart };
}

const paintings = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
mkdirSync(OUTPUT_DIR, { recursive: true });

const usedPhotos = new Set(paintings.map((p) => p.photo).filter(Boolean));
const usedCredits = new Set(paintings.map((p) => p.photo_credit).filter(Boolean));

let added = 0;
let skipped = 0;

for (let idx = 0; idx < paintings.length; idx += 1) {
    const painting = paintings[idx];
    if (painting.photo) continue;

    const { title, artist } = parsePaintingQuery(painting.name);
    const fullQuery = artist ? `${title} ${artist}` : title;
    try {
        let found = await findWikiLeadImage(`${fullQuery} painting`, usedCredits);
        if (!found && artist) {
            found = await searchCommonsPainting(`${title} ${artist}`, usedCredits);
        }
        if (!found) {
            found = await searchCommonsPainting(`${fullQuery} portrait`, usedCredits);
        }
        if (!found) {
            skipped += 1;
            console.log(`[skip] ${painting.name}`);
            continue;
        }

        const slug = slugify(painting.name) || `painting-${idx}`;
        let photoPath = `/paintings/${slug}.jpg`;
        let suffix = 2;
        while (usedPhotos.has(photoPath)) {
            photoPath = `/paintings/${slug}-${suffix}.jpg`;
            suffix += 1;
        }

        const outFile = `public${photoPath}`;
        if (!existsSync(outFile)) {
            const buf = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(found.fileName)}?width=900`);
            await sharp(buf)
                .rotate()
                .resize({ width: 640, height: 800, fit: 'inside', withoutEnlargement: true })
                .jpeg({ quality: 80, mozjpeg: true })
                .toFile(outFile);
        }

        painting.photo = photoPath;
        painting.photo_credit = found.creditUrl;
        usedPhotos.add(photoPath);
        usedCredits.add(found.creditUrl);
        added += 1;
        if (added % 10 === 0 || added <= 5) {
            console.log(`[painting ${added}] ${painting.name} -> ${photoPath} (${found.license})`);
        }
    } catch (err) {
        console.warn(`[err] ${painting.name}: ${err.message}`);
        skipped += 1;
    }
}

const formatCompactArray = (items) => `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`;
writeFileSync(DATA_PATH, formatCompactArray(paintings));
console.log(`Added ${added} painting photos (${skipped} skipped). Total with photos: ${paintings.filter((p) => p.photo).length}/${paintings.length}`);
