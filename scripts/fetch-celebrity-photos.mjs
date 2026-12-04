// Downloads the openly licensed Wikimedia Commons portraits listed in scripts/celebrity-pairs.json.
//   output: public/celebrity-photos/<slug>.jpg (max 800px) and <slug>-thumb.jpg (max 400px)
//   credits: scripts/celebrity-photo-credits.json (author, license and source page for each photo)
// Only files under a free license (CC BY, CC BY-SA, CC0 or public domain) are accepted.
// These are only used by the dev-only seeding panel (src/components/DevSeedPanel.jsx), and Firebase
// Hosting ignores them. Safe to re-run. Usage: npm run fetch:celebrity-photos
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const OUTPUT_DIR = 'public/celebrity-photos';
const HEADERS = { 'User-Agent': 'doppelverse-seed/1.0 (https://github.com/lepi99/doppelverse)' };
const FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;

const slugify = (name) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const stripHtml = (html = '') => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

async function getJson(url) {
    const response = await fetch(url, { headers: HEADERS });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    return response.json();
}

async function getBuffer(url) {
    // Commons rate-limits bursts, so retry politely.
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        const response = await fetch(url, { headers: HEADERS });
        if (response.ok) return Buffer.from(await response.arrayBuffer());
        if (response.status !== 429 && response.status < 500) throw new Error(`${response.status} for ${url}`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
    }
    throw new Error(`Gave up downloading ${url}`);
}

const { pairs } = JSON.parse(readFileSync('scripts/celebrity-pairs.json', 'utf8'));
mkdirSync(OUTPUT_DIR, { recursive: true });

const credits = {};
for (const person of pairs.flatMap((pair) => [pair.first, pair.second])) {
    const title = `File:${person.file}`;
    const query = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
        + '&iiprop=extmetadata|url&iiextmetadatafilter=LicenseShortName|Artist|LicenseUrl'
        + `&titles=${encodeURIComponent(title)}`,
    );
    const info = Object.values(query.query.pages)[0].imageinfo?.[0];
    if (!info) throw new Error(`${person.name}: ${person.file} is not on Wikimedia Commons`);

    const license = info.extmetadata.LicenseShortName?.value || '';
    if (!FREE_LICENSE.test(license)) throw new Error(`${person.name}: "${license}" is not an accepted free license`);

    const slug = slugify(person.name);
    const source = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(person.file)}?width=1200`);
    const image = sharp(source).rotate();
    await image.clone().resize({ width: 800, height: 1000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(`${OUTPUT_DIR}/${slug}.jpg`);
    await image.clone().resize({ width: 400, height: 400, fit: 'cover', position: 'attention' }).jpeg({ quality: 75, mozjpeg: true }).toFile(`${OUTPUT_DIR}/${slug}-thumb.jpg`);

    credits[person.name] = {
        slug,
        author: stripHtml(info.extmetadata.Artist?.value) || 'Unknown',
        license,
        licenseUrl: info.extmetadata.LicenseUrl?.value || '',
        sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
    };
    console.log(`${person.name} -> ${slug}.jpg (${license})`);
}

writeFileSync('scripts/celebrity-photo-credits.json', JSON.stringify(credits, null, 2) + '\n');
console.log(`Saved ${Object.keys(credits).length} photos and credits.`);
