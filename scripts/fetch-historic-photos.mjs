// Fetches openly licensed Wikimedia Commons portraits for historic figures in
// public/historic_figures_characterization.json that do not yet have a photo.
// Saves 640px JPEGs under public/historic_figures/ and updates photo + photo_credit.
// Safe to re-run (skips entries that already have a photo).
// Usage: node scripts/fetch-historic-photos.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const DATA_PATH = 'public/historic_figures_characterization.json';
const OUTPUT_DIR = 'public/historic_figures';
const HEADERS = { 'User-Agent': 'doppelverse-historic/1.0 (https://github.com/lepi99/doppelverse)' };
const FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BAD_TITLE = /(map|plan|floorplan|diagram|icon|logo|flag|coin|stamp|signature|coat_of_arms|grave|tomb|memorial_plaque|birthplace|house)/i;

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
    if ((info.width || 0) < 250 || (info.height || 0) < 250) return null;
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

async function searchCommonsPortrait(query, usedCredits) {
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

const figures = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
mkdirSync(OUTPUT_DIR, { recursive: true });

const usedPhotos = new Set(figures.map((f) => f.photo).filter(Boolean));
const usedCredits = new Set(figures.map((f) => f.photo_credit).filter(Boolean));

let added = 0;
let skipped = 0;

for (let idx = 0; idx < figures.length; idx += 1) {
    const figure = figures[idx];
    if (figure.photo) continue;

    const baseName = figure.name.replace(/\s*\([^)]*\)/g, '').trim();
    try {
        let found = await findWikiLeadImage(figure.name, usedCredits);
        if (!found && baseName !== figure.name) {
            found = await findWikiLeadImage(baseName, usedCredits);
        }
        if (!found) {
            found = await searchCommonsPortrait(`${baseName} portrait OR bust OR statue`, usedCredits);
        }
        if (!found) {
            skipped += 1;
            console.log(`[skip] ${figure.name}`);
            continue;
        }

        const slug = slugify(figure.name) || `figure-${idx}`;
        let photoPath = `/historic_figures/${slug}.jpg`;
        let suffix = 2;
        while (usedPhotos.has(photoPath)) {
            photoPath = `/historic_figures/${slug}-${suffix}.jpg`;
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

        figure.photo = photoPath;
        figure.photo_credit = found.creditUrl;
        usedPhotos.add(photoPath);
        usedCredits.add(found.creditUrl);
        added += 1;
        if (added % 10 === 0 || added <= 5) {
            console.log(`[historic ${added}] ${figure.name} -> ${photoPath} (${found.license})`);
        }
    } catch (err) {
        console.warn(`[err] ${figure.name}: ${err.message}`);
        skipped += 1;
    }
}

const formatCompactArray = (items) => `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`;
writeFileSync(DATA_PATH, formatCompactArray(figures));
console.log(`Added ${added} historic figure photos (${skipped} skipped). Total with photos: ${figures.filter((f) => f.photo).length}/${figures.length}`);
