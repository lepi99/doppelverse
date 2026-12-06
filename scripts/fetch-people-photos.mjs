// Copies the 20 already-verified celebrity-pairs portraits into public/people/ and fetches
// additional openly licensed (CC BY, CC BY-SA, CC0, Public Domain) Wikimedia Commons portraits
// for a diverse set of recognizable global figures.
// Usage: node scripts/fetch-people-photos.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const OUTPUT_DIR = 'public/people';
const CREDITS_FILE = 'scripts/people-photo-credits.json';
const HEADERS = { 'User-Agent': 'doppelverse-people/1.0 (https://github.com/lepi99/doppelverse)' };
const FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;

const slugify = (name) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const stripHtml = (html = '') => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// Additional diverse recognizable people (Wikipedia article title -> display name)
const EXTRA_PEOPLE = [
    { name: 'Morgan Freeman', wiki: 'Morgan Freeman' },
    { name: 'Dwayne Johnson', wiki: 'Dwayne Johnson' },
    { name: 'Idris Elba', wiki: 'Idris Elba' },
    { name: 'Samuel L. Jackson', wiki: 'Samuel L. Jackson' },
    { name: 'Rihanna', wiki: 'Rihanna' },
    { name: 'Beyoncé', wiki: 'Beyoncé' },
    { name: 'Zendaya', wiki: 'Zendaya' },
    { name: 'Serena Williams', wiki: 'Serena Williams' },
    { name: 'Oprah Winfrey', wiki: 'Oprah Winfrey' },
    { name: 'Cristiano Ronaldo', wiki: 'Cristiano Ronaldo' },
    { name: 'Lionel Messi', wiki: 'Lionel Messi' },
    { name: 'Jackie Chan', wiki: 'Jackie Chan' },
    { name: 'Michelle Yeoh', wiki: 'Michelle Yeoh' },
    { name: 'Sandra Oh', wiki: 'Sandra Oh' },
    { name: 'Dev Patel', wiki: 'Dev Patel' },
    { name: 'Pedro Pascal', wiki: 'Pedro Pascal' },
    { name: 'Salma Hayek', wiki: 'Salma Hayek' },
    { name: 'Bruno Mars', wiki: 'Bruno Mars' },
    { name: 'Taylor Swift', wiki: 'Taylor Swift' },
    { name: 'Ed Sheeran', wiki: 'Ed Sheeran' },
    { name: 'Scarlett Johansson', wiki: 'Scarlett Johansson' },
    { name: 'Emma Watson', wiki: 'Emma Watson' },
    { name: 'Robert Downey Jr.', wiki: 'Robert Downey Jr.' },
    { name: 'Benedict Cumberbatch', wiki: 'Benedict Cumberbatch' },
    { name: 'Rowan Atkinson', wiki: 'Rowan Atkinson' },
    { name: 'Danny DeVito', wiki: 'Danny DeVito' },
    { name: 'Leonardo DiCaprio', wiki: 'Leonardo DiCaprio' },
    { name: 'Tom Hanks', wiki: 'Tom Hanks' },
    { name: 'Meryl Streep', wiki: 'Meryl Streep' },
    { name: 'Lady Gaga', wiki: 'Lady Gaga' },
];

async function getJson(url) {
    const response = await fetch(url, { headers: HEADERS });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    return response.json();
}

async function getBuffer(url) {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        const response = await fetch(url, { headers: HEADERS });
        if (response.ok) return Buffer.from(await response.arrayBuffer());
        if (response.status !== 429 && response.status < 500) throw new Error(`${response.status} for ${url}`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 2500));
    }
    throw new Error(`Gave up downloading ${url}`);
}

async function savePortrait(buffer, outPath) {
    await sharp(buffer)
        .rotate()
        .resize({ width: 640, height: 800, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(outPath);
}

mkdirSync(OUTPUT_DIR, { recursive: true });
const credits = {};

// 1. Copy & optimize the 20 already-downloaded verified celebrity portraits.
const seedCredits = JSON.parse(readFileSync('scripts/celebrity-photo-credits.json', 'utf8'));
for (const [name, info] of Object.entries(seedCredits)) {
    const src = `public/celebrity-photos/${info.slug}.jpg`;
    const dst = `${OUTPUT_DIR}/${info.slug}.jpg`;
    if (existsSync(src)) {
        await savePortrait(readFileSync(src), dst);
        credits[name] = {
            photo: `/people/${info.slug}.jpg`,
            photo_credit: `${info.author} (${info.license}) — ${info.sourceUrl}`,
            sourceUrl: info.sourceUrl,
            license: info.license,
            author: info.author,
        };
        console.log(`[seed] ${name} -> /people/${info.slug}.jpg`);
    }
}

// 2. Fetch Wikimedia Commons lead portraits for additional diverse icons.
for (const person of EXTRA_PEOPLE) {
    const slug = slugify(person.name);
    const dst = `${OUTPUT_DIR}/${slug}.jpg`;
    try {
        const wp = await getJson(
            'https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=name'
            + `&titles=${encodeURIComponent(person.wiki)}`,
        );
        const page = Object.values(wp.query.pages)[0];
        const fileName = page?.pageimage;
        if (!fileName) {
            console.warn(`[skip] ${person.name}: no Wikipedia lead image`);
            continue;
        }
        const title = `File:${fileName}`;
        const commons = await getJson(
            'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
            + '&iiprop=extmetadata|url&iiextmetadatafilter=LicenseShortName|Artist|LicenseUrl'
            + `&titles=${encodeURIComponent(title)}`,
        );
        const info = Object.values(commons.query.pages)[0]?.imageinfo?.[0];
        if (!info) {
            console.warn(`[skip] ${person.name}: ${fileName} not on Commons`);
            continue;
        }
        const license = info.extmetadata?.LicenseShortName?.value || '';
        if (!FREE_LICENSE.test(license)) {
            console.warn(`[skip] ${person.name}: license "${license}" not free`);
            continue;
        }
        const sourceUrl = info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`;
        const author = stripHtml(info.extmetadata?.Artist?.value) || 'Unknown';
        if (!existsSync(dst)) {
            const buffer = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=900`);
            await savePortrait(buffer, dst);
        }
        credits[person.name] = {
            photo: `/people/${slug}.jpg`,
            photo_credit: `${author} (${license}) — ${sourceUrl}`,
            sourceUrl,
            license,
            author,
        };
        console.log(`[commons] ${person.name} -> /people/${slug}.jpg (${license})`);
    } catch (error) {
        console.warn(`[skip] ${person.name}: ${error.message}`);
    }
}

writeFileSync(CREDITS_FILE, JSON.stringify(credits, null, 2) + '\n');
console.log(`Prepared ${Object.keys(credits).length} people portraits.`);
