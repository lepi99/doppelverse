// Builds web-sized animal photos and links them from public/characterization.json.
//   source photos: assets/animals-original/   (full-size originals, not deployed)
//   mapping:       scripts/animal-photo-map.json
//   output photos: public/animal-photos/<slug>.jpg   (max 640px, JPEG)
// Safe to re-run. Usage: npm run build:animal-photos
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SOURCE_DIR = 'assets/animals-original';
const OUTPUT_DIR = 'public/animal-photos';
const MAX_SIZE = 640;

const slugify = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const mapping = JSON.parse(readFileSync('scripts/animal-photo-map.json', 'utf8'));
const animals = JSON.parse(readFileSync('public/characterization.json', 'utf8'));
const names = new Set(animals.map((animal) => animal.name));

const unknown = Object.keys(mapping).filter((name) => !name.startsWith('_') && !names.has(name));
if (unknown.length) throw new Error(`Mapped animals not found in characterization.json: ${unknown.join(', ')}`);

mkdirSync(OUTPUT_DIR, { recursive: true });

const linked = [];
for (const animal of animals) {
    const entry = mapping[animal.name];
    if (!entry) {
        delete animal.photo; // keep the data in step with the mapping
        continue;
    }
    const output = `${slugify(animal.name)}.jpg`;
    await sharp(`${SOURCE_DIR}/${entry.source}`)
        .rotate() // honour EXIF orientation
        .resize({ width: MAX_SIZE, height: MAX_SIZE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: true })
        .toFile(`${OUTPUT_DIR}/${output}`);
    animal.photo = `/animal-photos/${output}`;
    animal.photo_credit = entry.credit || '';
    linked.push(`${animal.name} -> ${output} (${entry.confidence})`);
}

writeFileSync('public/characterization.json', JSON.stringify(animals, null, 2) + '\n');
console.log(`Linked ${linked.length} of ${animals.length} animals to photos:`);
linked.forEach((line) => console.log('  ' + line));
