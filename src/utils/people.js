import { normalizeEntityName } from './firestoreSchema.js';

export function buildKnownPeople(matches) {
    const peopleByName = new Map();

    const addPerson = (name, image, tags = []) => {
        const trimmedName = String(name || '').trim();
        if (!trimmedName) return;

        const key = normalizeEntityName(trimmedName);
        const person = peopleByName.get(key) || { name: trimmedName, images: [], tags: [] };
        if (image && !person.images.includes(image)) person.images.push(image);
        tags.forEach(tag => {
            if (tag && !person.tags.includes(tag)) person.tags.push(tag);
        });
        peopleByName.set(key, person);
    };

    matches.forEach(match => {
        if (match.matchType !== 'user_suggested') {
            addPerson(match.celebrityName, '', match.customTags);
            return;
        }

        const first = match.firstPerson || {};
        const second = match.secondPerson || {};
        addPerson(first.name || match.celebrityName, match.famousImageUrl, first.tags || match.customTags);
        addPerson(second.name || match.candidateName, match.userImageUrl, second.tags || match.customTags);
    });

    return Array.from(peopleByName.values()).sort((a, b) => a.name.localeCompare(b.name));
}
