// Fetches public-domain Wikimedia Commons illustrations for cartoons in
// public/cartoons_characterization.json (missing photos + curated US/EU public-domain
// storybook/comic additions whose creators died in 1955 or earlier). Also fills
// the remaining missing photo credits for Horse (animals) and Keanu Reeves (known people).
// Usage: node scripts/fetch-cartoon-photos.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const CARTOONS_PATH = 'public/cartoons_characterization.json';
const CARTOONS_DIR = 'public/cartoons';
const HEADERS = { 'User-Agent': 'doppelverse-cartoons/1.0 (https://github.com/lepi99/doppelverse)' };
const PD_OR_FREE_LICENSE = /^(CC BY(-SA)? [\d.]+|CC0.*|Public domain.*)$/i;
const PD_ONLY_LICENSE = /^(CC0.*|Public domain.*)$/i;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BAD_TITLE = /(map|plan|diagram|icon|logo|flag|coin|stamp|signature|grave|tomb|movie_poster|film_still|cosplay|doll|toy)/i;

const slugify = (name) => name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);

const stripHtml = (html = '') => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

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

async function inspectCommonsFile(fileName, usedCredits, licenseRegex = PD_ONLY_LICENSE) {
    const title = fileName.startsWith('File:') ? fileName : `File:${fileName}`;
    if (BAD_TITLE.test(title)) return null;
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
        + '&iiprop=extmetadata|url|mime|size&iiextmetadatafilter=LicenseShortName|Artist'
        + `&titles=${encodeURIComponent(title)}`,
    );
    const page = Object.values(data.query?.pages || {})[0];
    const info = page?.imageinfo?.[0];
    if (!info) return null;
    if (!ALLOWED_MIMES.has(info.mime)) return null;
    if ((info.width || 0) < 240 || (info.height || 0) < 240) return null;
    const license = info.extmetadata?.LicenseShortName?.value || '';
    if (!licenseRegex.test(license)) return null;
    const canonicalTitle = page.title || title;
    const creditUrl = buildCommonsCreditUrl(canonicalTitle);
    if (usedCredits.has(creditUrl)) return null;
    return {
        fileName: canonicalTitle.replace(/^File:/, ''),
        author: stripHtml(info.extmetadata?.Artist?.value) || 'Unknown',
        creditUrl,
        license,
    };
}

async function searchCommons(query, usedCredits, licenseRegex = PD_ONLY_LICENSE) {
    const data = await getJson(
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=8'
        + `&srsearch=${encodeURIComponent(`${query} filetype:bitmap`)}`,
    );
    for (const hit of data.query?.search || []) {
        const inspected = await inspectCommonsFile(hit.title, usedCredits, licenseRegex);
        if (inspected) return inspected;
    }
    return null;
}

async function findWikiLeadImage(wikiTitle, usedCredits, licenseRegex = PD_OR_FREE_LICENSE) {
    const data = await getJson(
        'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name'
        + `&titles=${encodeURIComponent(wikiTitle)}`,
    );
    const page = Object.values(data.query?.pages || {})[0];
    if (!page?.pageimage) return null;
    return inspectCommonsFile(page.pageimage, usedCredits, licenseRegex);
}

// Curated US + EU public-domain storybook & comic characters (published <= 1923, creators died <= 1954).
const EXTRA_CARTOONS = [
    {
        name: 'Alice (Alice in Wonderland)',
        type: 'Storybook',
        query: 'Alice Tenniel Wonderland illustration',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Large'], Shape: ['Round'], Placement: ['Proportional'], Color: ['Light (Blue/Gray)'] },
            Nose: { Length: ['Short'], Width: ['Narrow / Slender'], Shape: ['Button (Small and rounded)'] },
            'Cheeks & Cheekbones': { Cheeks: ['Full / Round'] },
            Mouth: { 'Shape & Size': ['Narrow'] },
            Hair: { 'Length (Size)': ['Long'], Density: ['Thick / Dense'], Type: ['Sleek / Straight'], Color: ['Blonde'] },
            'Jaw & Chin': { 'Jawline Shape': ['Rounded'], Chin: ['Rounded'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'The Mad Hatter',
        type: 'Storybook',
        query: 'Mad Hatter Tenniel illustration',
        features: {
            'Face/Head Shape': { Shape: ['Long'] },
            Eyes: { Size: ['Large'], Shape: ['Round'], Placement: ['Wide-set'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Long'], Width: ['Broad / Wide'], Shape: ['Aquiline / Hooked (Prominent bridge)'] },
            Mouth: { 'Shape & Size': ['Wide', 'Smile-like appearance'] },
            Hair: { 'Length (Size)': ['Medium'], Density: ['Thick / Dense'], Type: ['Curly / Fluffy'], Color: ['Gray / White'] },
            'Jaw & Chin': { 'Jawline Shape': ['Defined / V-shaped'], Chin: ['Prominent'] },
            'Expressive Face': { 'Common Expressions': ['Raised eyebrows'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Angled / Prominent Profile (similar to dolichocephalic)'] },
        },
    },
    {
        name: 'The White Rabbit',
        type: 'Animal Cartoon',
        query: 'White Rabbit Tenniel Alice',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Medium / Proportional'], Shape: ['Round'], Placement: ['Wide-set'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Short'], Width: ['Narrow / Slender'], Shape: ['Button (Small and rounded)'] },
            'Cheeks & Cheekbones': { Cheeks: ['Full / Round'] },
            Mouth: { 'Shape & Size': ['Narrow'] },
            'Ears (hears)': { Size: ['Large'], Shape: ['Pointy'] },
            Hair: { Color: ['Gray / White'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'Queen of Hearts',
        type: 'Storybook',
        query: 'Queen of Hearts Tenniel Alice',
        features: {
            'Face/Head Shape': { Shape: ['Square'] },
            Eyes: { Size: ['Small'], Shape: ['Deep-set'], Placement: ['Close-set'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Long'], Width: ['Medium'], Shape: ['Aquiline / Hooked (Prominent bridge)'] },
            Mouth: { 'Shape & Size': ['Wide', 'Thin Lips'] },
            'Jaw & Chin': { 'Jawline Shape': ['Strong / Square'], Chin: ['Prominent'] },
            'Expressive Face': { 'Common Expressions': ['Engaged / Intense look'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Angled / Prominent Profile (similar to dolichocephalic)'] },
        },
    },
    {
        name: 'Dorothy Gale',
        type: 'Storybook',
        query: 'Dorothy Denslow Wizard of Oz',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Large'], Shape: ['Round'], Placement: ['Proportional'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Short'], Width: ['Narrow / Slender'], Shape: ['Button (Small and rounded)'] },
            'Cheeks & Cheekbones': { Cheeks: ['Full / Round'] },
            Mouth: { 'Shape & Size': ['Smile-like appearance'] },
            Hair: { 'Length (Size)': ['Long'], Density: ['Thick / Dense'], Type: ['Wavy / Flowing'], Color: ['Brown'] },
            'Jaw & Chin': { 'Jawline Shape': ['Rounded'], Chin: ['Rounded'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'The Scarecrow (Oz)',
        type: 'Storybook',
        query: 'Scarecrow Denslow Wizard of Oz',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Medium / Proportional'], Shape: ['Round'], Placement: ['Wide-set'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Short'], Width: ['Medium'], Shape: ['Button (Small and rounded)'] },
            Mouth: { 'Shape & Size': ['Wide', 'Smile-like appearance'] },
            'Jaw & Chin': { 'Jawline Shape': ['Rounded'], Chin: ['Rounded'] },
            'Expressive Face': { 'Common Expressions': ['Natural smile-like appearance'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'Tin Woodman',
        type: 'Storybook',
        query: 'Tin Woodman Denslow Wizard of Oz',
        features: {
            'Face/Head Shape': { Shape: ['Square'] },
            Eyes: { Size: ['Small'], Shape: ['Round'], Placement: ['Proportional'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Long'], Width: ['Narrow / Slender'], Shape: ['Straight'] },
            Mouth: { 'Shape & Size': ['Thin Lips'] },
            'Jaw & Chin': { 'Jawline Shape': ['Strong / Square'], Chin: ['Prominent'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'Cowardly Lion',
        type: 'Animal Cartoon',
        query: 'Cowardly Lion Denslow Wizard of Oz',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Large'], Shape: ['Downturned'], Placement: ['Wide-set'], Color: ['Amber/Gold'] },
            Nose: { Length: ['Medium / Proportional'], Width: ['Broad / Wide'], Shape: ['Flat'] },
            'Cheeks & Cheekbones': { Cheeks: ['Full / Round'] },
            Hair: { 'Length (Size)': ['Long'], Density: ['Thick / Dense'], Type: ['Curly / Fluffy'], Color: ['Brown'] },
            'Facial Hair': { Type: ['Beard / Goatee'] },
            'Expressive Face': { 'Common Expressions': ['"Puppy-dog eyes" (raised inner eyebrow)'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Flat Profile (similar to brachycephalic)'] },
        },
    },
    {
        name: 'Little Red Riding Hood',
        type: 'Storybook',
        query: 'Little Red Riding Hood Gustave Dore',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Large'], Shape: ['Round'], Placement: ['Proportional'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Short'], Width: ['Narrow / Slender'], Shape: ['Button (Small and rounded)'] },
            'Cheeks & Cheekbones': { Cheeks: ['Full / Round'] },
            Mouth: { 'Shape & Size': ['Narrow'] },
            Hair: { 'Length (Size)': ['Medium'], Density: ['Average'], Type: ['Wavy / Flowing'], Color: ['Brown'] },
            'Jaw & Chin': { 'Jawline Shape': ['Rounded'], Chin: ['Rounded'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'Robin Hood',
        type: 'Storybook',
        query: 'Robin Hood Howard Pyle illustration',
        features: {
            'Face/Head Shape': { Shape: ['Oval'] },
            Eyes: { Size: ['Medium / Proportional'], Shape: ['Almond-shaped'], Placement: ['Proportional'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Medium / Proportional'], Width: ['Medium'], Shape: ['Straight'] },
            Mouth: { 'Shape & Size': ['Smile-like appearance'] },
            'Jaw & Chin': { 'Jawline Shape': ['Strong / Square'], Chin: ['Prominent'] },
            'Facial Hair': { Type: ['Clean-shaven / No Facial Hair'] },
            'Expressive Face': { 'Common Expressions': ['Engaged / Intense look'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'Sherlock Holmes',
        type: 'Storybook',
        query: 'Sherlock Holmes Sidney Paget',
        features: {
            'Face/Head Shape': { Shape: ['Long'] },
            Eyes: { Size: ['Medium / Proportional'], Shape: ['Deep-set'], Placement: ['Close-set'], Color: ['Light (Blue/Gray)'] },
            Nose: { Length: ['Long'], Width: ['Narrow / Slender'], Shape: ['Aquiline / Hooked (Prominent bridge)'] },
            Mouth: { 'Shape & Size': ['Thin Lips'] },
            Hair: { 'Length (Size)': ['Short'], Density: ['Average'], Type: ['Sleek / Straight'], Color: ['Black'] },
            'Jaw & Chin': { 'Jawline Shape': ['Defined / V-shaped'], Chin: ['Prominent'] },
            'Facial Hair': { Type: ['Clean-shaven / No Facial Hair'] },
            'Expressive Face': { 'Common Expressions': ['Engaged / Intense look'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Angled / Prominent Profile (similar to dolichocephalic)'] },
        },
    },
    {
        name: 'Don Quixote',
        type: 'Storybook',
        query: 'Don Quixote Gustave Dore',
        features: {
            'Face/Head Shape': { Shape: ['Long'] },
            Eyes: { Size: ['Small'], Shape: ['Deep-set'], Placement: ['Close-set'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Long'], Width: ['Narrow / Slender'], Shape: ['Aquiline / Hooked (Prominent bridge)'] },
            'Cheeks & Cheekbones': { Cheekbones: ['Defined / High'] },
            'Facial Hair': { Type: ['Beard / Goatee', 'Mustache'] },
            Hair: { 'Length (Size)': ['Short'], Density: ['Thin / Sparse'], Color: ['Gray / White'] },
            'Jaw & Chin': { 'Jawline Shape': ['Defined / V-shaped'], Chin: ['Prominent'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Angled / Prominent Profile (similar to dolichocephalic)'] },
        },
    },
    {
        name: 'Peter Pan',
        type: 'Storybook',
        query: 'Peter Pan F D Bedford illustration',
        features: {
            'Face/Head Shape': { Shape: ['Heart-shaped'] },
            Eyes: { Size: ['Medium / Proportional'], Shape: ['Almond-shaped'], Placement: ['Proportional'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Short'], Width: ['Narrow / Slender'], Shape: ['Straight'] },
            Mouth: { 'Shape & Size': ['Smile-like appearance'] },
            Hair: { 'Length (Size)': ['Short'], Density: ['Thick / Dense'], Type: ['Curly / Fluffy'], Color: ['Brown'] },
            'Ears (hears)': { Size: ['Medium'], Shape: ['Pointy'] },
            'Jaw & Chin': { 'Jawline Shape': ['Defined / V-shaped'], Chin: ['Rounded'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Average / Proportional Profile'] },
        },
    },
    {
        name: 'Jemima Puddle-Duck',
        type: 'Animal Cartoon',
        query: 'Jemima Puddle-Duck Beatrix Potter',
        features: {
            'Face/Head Shape': { Shape: ['Round'] },
            Eyes: { Size: ['Small'], Shape: ['Round'], Placement: ['Wide-set'], Color: ['Dark (Brown/Black)'] },
            Nose: { Length: ['Long'], Width: ['Broad / Wide'], Shape: ['Flat'] },
            'Cheeks & Cheekbones': { Cheeks: ['Full / Round'] },
            Mouth: { 'Shape & Size': ['Wide'] },
            'Cranio-Facial Angle': { 'Profile Angle': ['Angled / Prominent Profile (similar to dolichocephalic)'] },
        },
    },
];

// 1. Fill missing photos & add new US+EU public-domain cartoons
const cartoons = JSON.parse(readFileSync(CARTOONS_PATH, 'utf8'));
mkdirSync(CARTOONS_DIR, { recursive: true });
const usedCartoonPhotos = new Set(cartoons.map((c) => c.photo).filter(Boolean));
const usedCartoonCredits = new Set(cartoons.map((c) => c.photo_credit).filter(Boolean));
const existingCartoonNames = new Set(cartoons.map((c) => c.name));

const MISSING_CARTOON_QUERIES = {
    'Princess Ozma': 'Princess Ozma John R Neill Oz',
    Badroulbadour: 'Badroulbadour',
};

async function saveCartoonImage(name, found) {
    const slug = slugify(name);
    let photoPath = `/cartoons/${slug}.jpg`;
    let suffix = 2;
    while (usedCartoonPhotos.has(photoPath)) {
        photoPath = `/cartoons/${slug}-${suffix}.jpg`;
        suffix += 1;
    }
    const outFile = `public${photoPath}`;
    if (!existsSync(outFile)) {
        const buf = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(found.fileName)}?width=900`);
        await sharp(buf)
            .rotate()
            .resize({ width: 640, height: 800, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82, mozjpeg: true })
            .toFile(outFile);
    }
    usedCartoonPhotos.add(photoPath);
    usedCartoonCredits.add(found.creditUrl);
    return photoPath;
}

for (const cartoon of cartoons) {
    if (cartoon.photo) continue;
    const query = MISSING_CARTOON_QUERIES[cartoon.name] || `${cartoon.name} illustration`;
    const found = await searchCommons(query, usedCartoonCredits, PD_ONLY_LICENSE);
    if (found) {
        cartoon.photo = await saveCartoonImage(cartoon.name, found);
        cartoon.photo_credit = found.creditUrl;
        console.log(`[cartoon fill] ${cartoon.name} -> ${cartoon.photo} (${found.license})`);
    } else {
        console.warn(`[cartoon skip] ${cartoon.name}`);
    }
}

for (const entry of EXTRA_CARTOONS) {
    if (existingCartoonNames.has(entry.name)) continue;
    const found = await searchCommons(entry.query, usedCartoonCredits, PD_ONLY_LICENSE);
    if (!found) {
        console.warn(`[cartoon new skip] ${entry.name}`);
        continue;
    }
    const photo = await saveCartoonImage(entry.name, found);
    cartoons.push({
        name: entry.name,
        type: entry.type,
        photo,
        photo_credit: found.creditUrl,
        features: entry.features,
    });
    existingCartoonNames.add(entry.name);
    console.log(`[cartoon new] ${entry.name} -> ${photo} (${found.license})`);
}

writeFileSync(CARTOONS_PATH, JSON.stringify(cartoons, null, 2) + '\n');
console.log(`Cartoons with photos: ${cartoons.filter((c) => c.photo).length}/${cartoons.length}`);

// 2. Replace uncredited Keanu Reeves photo with a verified openly licensed Wikimedia Commons portrait
const humansPath = 'public/humans_characterization.json';
const peopleCreditsPath = 'scripts/people-photo-credits.json';
const humans = JSON.parse(readFileSync(humansPath, 'utf8'));
const peopleCredits = JSON.parse(readFileSync(peopleCreditsPath, 'utf8'));
const keanu = humans.find((p) => p.name === 'Keanu Reeves');
if (keanu && !keanu.photo_credit) {
    const found = await findWikiLeadImage('Keanu Reeves', new Set(), PD_OR_FREE_LICENSE)
        || await searchCommons('Keanu Reeves portrait', new Set(), PD_OR_FREE_LICENSE);
    if (found) {
        const buf = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(found.fileName)}?width=900`);
        await sharp(buf)
            .rotate()
            .resize({ width: 640, height: 800, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82, mozjpeg: true })
            .toFile('public/people/keanu_reeves.jpg');
        keanu.photo_credit = `${found.author} (${found.license}) — ${found.creditUrl}`;
        peopleCredits['Keanu Reeves'] = {
            photo: '/people/keanu_reeves.jpg',
            photo_credit: keanu.photo_credit,
            sourceUrl: found.creditUrl,
            license: found.license,
            author: found.author,
        };
        writeFileSync(humansPath, JSON.stringify(humans, null, 2) + '\n');
        writeFileSync(peopleCreditsPath, JSON.stringify(peopleCredits, null, 2) + '\n');
        console.log(`[credit] Keanu Reeves -> ${keanu.photo_credit}`);
    }
}

// 3. Replace uncredited Horse photo with a verified openly licensed Wikimedia Commons photo
const animalMapPath = 'scripts/animal-photo-map.json';
const animalMap = JSON.parse(readFileSync(animalMapPath, 'utf8'));
if (animalMap.Horse && !animalMap.Horse.credit) {
    const found = await findWikiLeadImage('Horse', new Set(), PD_OR_FREE_LICENSE)
        || await searchCommons('Horse portrait head', new Set(), PD_OR_FREE_LICENSE);
    if (found) {
        const buf = await getBuffer(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(found.fileName)}?width=1000`);
        const sourceFile = 'commons-horse.jpg';
        writeFileSync(`assets/animals-original/${sourceFile}`, buf);
        animalMap.Horse = {
            source: sourceFile,
            confidence: 'high',
            credit: `${found.author} (${found.license}) — ${found.creditUrl}`,
        };
        writeFileSync(animalMapPath, JSON.stringify(animalMap, null, 2) + '\n');
        console.log(`[credit] Horse -> ${animalMap.Horse.credit}`);
    }
}
