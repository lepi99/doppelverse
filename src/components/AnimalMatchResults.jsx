import React, { useState } from 'react';
import { Box, Button, Chip, LinearProgress, Stack, Typography } from '@mui/material';
import { createMatchShareCard, downloadBlob } from '../utils/imageUtils.js';

const TYPE_EMOJI = {
    'Dog Breed': '🐕',
    'Cat Breed': '🐈',
    'Dinosaur': '🦖',
    'Farm Animal': '🐄',
    'Jungle Animal': '🐒',
    'Ocean Animal': '🐬',
    'Animal Cartoon': '🎨',
    'Comic Strip': '💬',
    Storybook: '📖',
    'Fairy Tale Princess': '👑',
    Statue: '🗿',
    Painting: '🖼️',
    'Historic Figure': '🏛️',
    Human: '🧑',
};

const MAX_REASON_CHIPS = 8;

export const animalEmoji = (type) => TYPE_EMOJI[type] || '🐾';

/** "Eyes · Size: Large" -- readable reason a feature matched. */
export const describeMatch = ({ category, feature, value }) => `${category} · ${feature}: ${value}`;

const AnimalPhoto = ({ animal, height, emojiSize, sx }) => (
    animal.photo ? (
        <Box
            component="img"
            src={animal.photo}
            alt={animal.name}
            loading="lazy"
            decoding="async"
            sx={{ width: '100%', height, objectFit: 'cover', objectPosition: 'center 20%', borderRadius: 2, ...sx }}
        />
    ) : (
        <Box
            role="img"
            aria-label={`${animal.name} (no photo yet)`}
            sx={{ width: '100%', height, borderRadius: 2, bgcolor: 'grey.100', display: 'grid', placeItems: 'center', fontSize: emojiSize, ...sx }}
        >
            {animalEmoji(animal.type)}
        </Box>
    )
);

/**
 * Shows the best look-alike (animal or known person) for the uploaded photo, why it matched, and the runners-up.
 * @param {string} imageUrl - Preview of the user's photo.
 * @param {Array} matches - Output of topAnimalMatches (best first).
 * @param {string} [heading] - Title of the result panel.
 * @param {Array<{id: string, label: string}>} [otherModes] - Other local categories to compare instantly using the cached profile.
 * @param {(modeId: string) => void} [onSelectMode]
 */
const AnimalMatchResults = ({ imageUrl, matches, heading = 'Your animal look-alike', otherModes = [], onSelectMode }) => {
    const [downloading, setDownloading] = useState(false);
    const [downloadNotice, setDownloadNotice] = useState('');
    if (!matches?.length) return null;
    const [best, ...others] = matches;
    const reasons = best.matches.slice(0, MAX_REASON_CHIPS);
    const hiddenReasons = best.matches.length - reasons.length;

    const handleDownloadCard = async () => {
        setDownloading(true);
        setDownloadNotice('');
        try {
            const blob = await createMatchShareCard({
                userImage: imageUrl,
                matchImage: best.photo || null,
                matchEmoji: animalEmoji(best.type),
                matchName: best.name,
                subtitle: best.type,
                percent: best.percent,
                heading,
            });
            if (!blob) {
                setDownloadNotice('Could not create share card in this browser.');
                return;
            }
            const slug = best.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'match';
            downloadBlob(blob, `doppelverse-${slug}.jpg`);
            setDownloadNotice('Share card downloaded.');
        } finally {
            setDownloading(false);
        }
    };

    return (
        <Box id="animal-result-display">
            <Typography variant="overline" color="primary" fontWeight="bold">Match Found</Typography>
            <Typography variant="h5" fontWeight="bold" mb={2.5}>{heading}</Typography>

            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 2, mb: 2 }}>
                <Box>
                    <Box component="img" src={imageUrl} alt="Your uploaded photo" sx={{ width: '100%', height: { xs: 160, sm: 240 }, objectFit: 'cover', borderRadius: 2 }} />
                    <Typography align="center" fontWeight="bold" mt={0.5}>You</Typography>
                </Box>
                <Box>
                    <AnimalPhoto animal={best} height={{ xs: 160, sm: 240 }} emojiSize={72} />
                    <Typography align="center" fontWeight="bold" mt={0.5}>{best.name}</Typography>
                </Box>
            </Box>
            {best.photo && best.photoCredit && (
                <Typography variant="caption" color="text.secondary" display="block" textAlign="right" mb={1}>
                    Photo: {best.photoCredit}
                </Typography>
            )}

            <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" useFlexGap mb={1}>
                <Typography variant="h4" fontWeight="bold" color="secondary.main">{best.name}</Typography>
                <Chip label={best.type} size="small" />
            </Stack>
            <Box display="flex" alignItems="center" gap={2} mb={2}>
                <LinearProgress
                    variant="determinate"
                    value={best.percent}
                    aria-label={`${best.percent}% match`}
                    sx={{ flex: 1, height: 10, borderRadius: 5 }}
                />
                <Typography fontWeight="bold" color="primary" sx={{ minWidth: 72, textAlign: 'right' }}>{best.percent}% match</Typography>
            </Box>
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap mb={2.5}>
                <Button size="small" variant="outlined" onClick={handleDownloadCard} disabled={downloading || !imageUrl}>
                    {downloading ? 'Preparing card…' : 'Download share card'}
                </Button>
                {downloadNotice && <Typography variant="caption" color="text.secondary">{downloadNotice}</Typography>}
            </Stack>

            {reasons.length > 0 && (
                <Box mb={3}>
                    <Typography variant="subtitle2" fontWeight="bold" mb={1}>Why you match</Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {reasons.map((reason) => (
                            <Chip key={`${reason.category}|${reason.feature}`} label={describeMatch(reason)} size="small" variant="outlined" />
                        ))}
                        {hiddenReasons > 0 && <Chip label={`+${hiddenReasons} more`} size="small" />}
                    </Stack>
                </Box>
            )}

            {others.length > 0 && (
                <Box mb={2}>
                    <Typography variant="subtitle2" fontWeight="bold" mb={1}>Other close matches</Typography>
                    <Stack spacing={1}>
                        {others.map((animal, index) => (
                            <Box key={animal.name} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <Typography sx={{ width: 20 }} color="text.secondary">{index + 2}.</Typography>
                                <AnimalPhoto animal={animal} height={44} emojiSize={28} sx={{ width: 44, flexShrink: 0 }} />
                                <Box flex={1} minWidth={0}>
                                    <Typography fontWeight="medium" noWrap>{animal.name}</Typography>
                                    <Typography variant="caption" color="text.secondary">{animal.type}</Typography>
                                </Box>
                                <Typography fontWeight="bold" color="text.secondary">{animal.percent}%</Typography>
                            </Box>
                        ))}
                    </Stack>
                </Box>
            )}

            {otherModes.length > 0 && onSelectMode && (
                <Box mb={2}>
                    <Typography variant="subtitle2" fontWeight="bold" mb={1}>
                        Compare this face with another category (instant)
                    </Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {otherModes.map((mode) => (
                            <Chip
                                key={mode.id}
                                label={mode.label}
                                size="small"
                                clickable
                                variant="outlined"
                                color="primary"
                                onClick={() => onSelectMode(mode.id)}
                            />
                        ))}
                    </Stack>
                </Box>
            )}

            <Typography variant="caption" color="text.secondary" display="block">
                Just for fun: based only on visible facial features. Doppelverse does not store your photo in this mode.
            </Typography>
        </Box>
    );
};

export default AnimalMatchResults;
