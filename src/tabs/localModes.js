import { ANIMAL_THEME_ID, CARTOON_THEME_ID, HISTORIC_THEME_ID, PAINTING_THEME_ID, PEOPLE_THEME_ID, STATUE_THEME_ID, findAnimalMatches, findCartoonMatches, findHistoricFigureMatches, findPaintingMatches, findPeopleMatches, findStatueMatches } from '../services/animalMatchService.js';

// Local-scoring modes: describe the face once, rank it against a static profile list, save nothing.
export const LOCAL_MODES = {
    [ANIMAL_THEME_ID]: {
        find: findAnimalMatches,
        chipLabel: '🐾 Animals',
        heading: 'Your animal look-alike',
        loadingTitle: 'Finding your animal look-alike...',
        loadingText: 'Describing your facial features and comparing them with the animals.',
    },
    [PEOPLE_THEME_ID]: {
        find: findPeopleMatches,
        chipLabel: '🧑 Known people',
        heading: 'Your known-people look-alike',
        loadingTitle: 'Finding your look-alike...',
        loadingText: 'Describing your facial features and comparing them with the known people.',
    },
    [CARTOON_THEME_ID]: {
        find: findCartoonMatches,
        chipLabel: '🎨 Cartoons',
        heading: 'Your cartoon look-alike',
        loadingTitle: 'Finding your cartoon look-alike...',
        loadingText: 'Describing your facial features and comparing them with the cartoons.',
    },
    [STATUE_THEME_ID]: {
        find: findStatueMatches,
        chipLabel: '🗿 Statues',
        heading: 'Your statue look-alike',
        loadingTitle: 'Finding your statue look-alike...',
        loadingText: 'Describing your facial features and comparing them with the famous statues.',
    },
    [PAINTING_THEME_ID]: {
        find: findPaintingMatches,
        chipLabel: '🖼️ Paintings',
        heading: 'Your painting look-alike',
        loadingTitle: 'Finding your painting look-alike...',
        loadingText: 'Describing your facial features and comparing them with the famous paintings.',
    },
    [HISTORIC_THEME_ID]: {
        find: findHistoricFigureMatches,
        chipLabel: '🏛️ Historic figures',
        heading: 'Your historic figure look-alike',
        loadingTitle: 'Finding your historic figure look-alike...',
        loadingText: 'Describing your facial features and comparing them with historic figures.',
    },
};
