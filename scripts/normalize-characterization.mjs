// Normalizes public/characterization.json so every animal feature value is an array of exact
// vocabulary values from public/characterization_map.json (the same shape the human profile uses).
// Usage: node scripts/normalize-characterization.mjs [--write]
import { readFileSync, writeFileSync } from 'node:fs';

const write = process.argv.includes('--write');
const map = JSON.parse(readFileSync('public/characterization_map.json', 'utf8'));
const animals = JSON.parse(readFileSync('public/characterization.json', 'utf8'));

// Lowercase, drop parentheticals, collapse whitespace.
const norm = (value) => String(value).toLowerCase().replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// True when `phrase` appears in `text` delimited by the string edges, commas, slashes, or " or ".
const containsPhrase = (text, phrase) =>
    new RegExp(`(^|[,/]\\s*|\\s+or\\s+)${escape(phrase)}(\\s*[,/]|\\s+or\\s+|$)`).test(text);

// "Rounded / Domed" -> ["rounded", "domed"]: lets a plain "Rounded" resolve to that option.
const slashAlternatives = (option) => norm(option).split(/\s+\/\s+/);

function resolve(rawValue, vocabulary) {
    const values = Array.isArray(rawValue) ? rawValue : [rawValue];
    const found = [];
    for (const raw of values) {
        // Exact vocabulary entry first (this also protects values like "Rounded / Domed").
        const exact = vocabulary.find((option) => option === raw);
        if (exact) { if (!found.includes(exact)) found.push(exact); continue; }

        const sources = [norm(raw)];
        // Parentheticals sometimes carry the real value, e.g. "Varies (Amber/Gold, Green/Hazel)".
        for (const inner of String(raw).matchAll(/\(([^)]*)\)/g)) sources.push(norm(inner[1]));

        // Longest vocabulary phrases first so "Wide, Full Lips" wins over shorter overlaps.
        const options = [...vocabulary].sort((a, b) => norm(b).length - norm(a).length);
        const before = found.length;
        for (const source of sources) {
            let remaining = source;
            for (const option of options) {
                const phrase = norm(option);
                if (phrase && containsPhrase(remaining, phrase)) {
                    if (!found.includes(option)) found.push(option);
                    remaining = remaining.replace(phrase, ' ');
                }
            }
            if (found.length > before) break;
        }
        if (found.length > before) continue;

        // Last resort: the value equals one side of a slash option ("Rounded" -> "Rounded / Domed").
        const alternative = vocabulary.find((option) => option.includes(' / ') && slashAlternatives(option).includes(norm(raw)));
        if (alternative && !found.includes(alternative)) found.push(alternative);
    }
    return found;
}

const stats = { total: 0, alreadyExact: 0, rewritten: 0, kept: 0, unresolved: [] };
const normalized = animals.map((animal) => {
    const features = {};
    for (const [category, subs] of Object.entries(animal.features || {})) {
        features[category] = {};
        for (const [sub, raw] of Object.entries(subs)) {
            stats.total++;
            const vocabulary = map[category]?.[sub];
            const resolved = vocabulary ? resolve(raw, vocabulary) : [];
            if (!resolved.length) {
                // Keep the original text so no information is lost; it simply never matches.
                stats.kept++;
                stats.unresolved.push(`${animal.name} | ${category} > ${sub} = ${JSON.stringify(raw)}`);
                features[category][sub] = Array.isArray(raw) ? raw : [raw];
                continue;
            }
            if (typeof raw === 'string' && resolved.length === 1 && resolved[0] === raw) stats.alreadyExact++;
            else stats.rewritten++;
            features[category][sub] = resolved;
        }
    }
    return { ...animal, features };
});

console.log(JSON.stringify({ total: stats.total, alreadyExact: stats.alreadyExact, rewritten: stats.rewritten, keptUnmapped: stats.kept }));
const interesting = stats.unresolved.filter((line) => !line.includes('Facial Texture / Skin Markings'));
console.log(`Unmapped outside Facial Texture / Skin Markings: ${interesting.length}`);
interesting.forEach((line) => console.log('  ', line));

if (write) {
    writeFileSync('public/characterization.json', JSON.stringify(normalized, null, 2) + '\n');
    console.log('Wrote public/characterization.json');
}
