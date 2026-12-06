// Fetches openly licensed Wikimedia Commons photos for statues in public/statues_characterization.json
// that do not yet have a photo. Saves 640px JPEGs under public/statues/ and updates photo + photo_credit.
// Safe to re-run (skips entries that already have a photo).
// Usage: node scripts/fetch-statue-photos.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const DATA_PATH = 'public/statues_characterization.json';
const OUTPUT_DIR = 'public/statues';
const HEADERS = { 'User-Agent': 'doppelverse-statues/1.0 (https://github.com/lepi99/doppelverse)' };
const FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BAD_TITLE = /(map|plan|floorplan|diagram|icon|logo|flag|coin|stamp|signature|engraving|drawing|sketch|painting|portrait_of|coat_of_arms)/i;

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
    // Match the strict test regex /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/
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
    // 1. Direct Wikipedia title lookup
    const direct = await getJson(
        'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name'
        + `&titles=${encodeURIComponent(queryTitle)}`,
    );
    const directPage = Object.values(direct.query?.pages || {})[0];
    if (directPage?.pageimage) {
        const inspected = await inspectCommonsFile(directPage.pageimage, usedCredits);
        if (inspected) return inspected;
    }

    // 2. Wikipedia search for the best matching article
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

async function searchCommonsStatue(query, usedCredits) {
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=5'
        + `&srsearch=${encodeURIComponent(`${query} filetype:bitmap`)}`,
    );
    for (const hit of data.query?.search || []) {
        const inspected = await inspectCommonsFile(hit.title, usedCredits);
        if (inspected) return inspected;
    }
    return null;
}

const statues = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
mkdirSync(OUTPUT_DIR, { recursive: true });

const usedPhotos = new Set(statues.map((s) => s.photo).filter(Boolean));
const usedCredits = new Set(statues.map((s) => s.photo_credit).filter(Boolean));

let added = 0;
let skipped = 0;

for (let idx = 0; idx < statues.length; idx += 1) {
    const statue = statues[idx];
    if (statue.photo) continue;

    const baseName = statue.name.replace(/\s*\([^)]*\)/g, '').trim();
    try {
        let found = await findWikiLeadImage(statue.name, usedCredits);
        if (!found && baseName !== statue.name) {
            found = await findWikiLeadImage(`${baseName} statue`, usedCredits);
        }
        if (!found) {
            found = await searchCommonsStatue(`${baseName} sculpture OR bust OR statue`, usedCredits);
        }
        if (!found) {
            skipped += 1;
            continue;
        }

        let slug = slugify(statue.name) || `statue-${idx}`;
        let photoPath = `/statues/${slug}.jpg`;
        let suffix = 2;
        while (usedPhotos.has(photoPath)) {
            photoPath = `/statues/${slug}-${suffix}.jpg`;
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

        statue.photo = photoPath;
        statue.photo_credit = found.creditUrl;
        usedPhotos.add(photoPath);
        usedCredits.add(found.creditUrl);
        added += 1;
        if (added % 10 === 0 || added <= 5) {
            console.log(`[statue ${added}] ${statue.name} -> ${photoPath} (${found.license})`);
        }
    } catch (err) {
        console.warn(`[skip] ${statue.name}: ${err.message}`);
        skipped += 1;
    }
}

writeFileSync(DATA_PATH, JSON.stringify(statues, null, 2) + '\n');
console.log(`Added ${added} statue photos (${skipped} skipped). Total with photos: ${statues.filter((s) => s.photo).length}/${statues.length}`);
