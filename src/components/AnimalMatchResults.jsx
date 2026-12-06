import React, { useEffect, useState } from 'react';
import { Box, Button, Chip, LinearProgress, Link, Stack, Typography } from '@mui/material';
import { canShareFiles, createMatchShareCard, downloadBlob, shareImageBlob } from '../utils/imageUtils.js';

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

const CATEGORY_LABELS = {
    'Ears (hears)': 'Ears',
    'Overall Jaw/Mouth Appearance': 'Jaw & Mouth',
    'Cranio-Facial Angle': 'Face Profile',
};

const FEATURE_LABELS = {
    'Length (Size)': 'Length',
    'Density (Sparse/Normal/Full)': 'Density',
};

export const animalEmoji = (type) => TYPE_EMOJI[type] || '🐾';

/** "Eyes · Size: Large" -- readable reason a feature matched. */
export const describeMatch = ({ category, feature, value }) => {
    const cleanCategory = CATEGORY_LABELS[category] || category;
    const cleanFeature = FEATURE_LABELS[feature] || feature;
    return `${cleanCategory} · ${cleanFeature}: ${value}`;
};

/** Splits a photo credit string into human-readable label and optional https:// link. */
export function parsePhotoCredit(credit) {
    const raw = String(credit || '').trim();
    if (!raw) return null;
    const urlMatch = raw.match(/https:\/\/\S+/);
    if (!urlMatch) return { label: raw, url: null };
    const url = urlMatch[0];
    const before = raw.slice(0, urlMatch.index).replace(/[\s—–-]+$/, '').trim();
    if (before) return { label: before, url };
    try {
        const host = new URL(url).hostname.replace(/^www\./, '');
        return { label: host === 'commons.wikimedia.org' ? 'Wikimedia Commons' : host, url };
    } catch {
        return { label: 'Source', url };
    }
}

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
 * Shows the best look-alike (animal, statue, painting, person, etc.) for the uploaded photo,
 * why it matched, and interactive runners-up so users can inspect or share any top match.
 * @param {string} imageUrl - Preview of the user's photo.
 * @param {Array} matches - Output of topAnimalMatches (best first).
 * @param {string} [heading] - Title of the result panel.
 * @param {Array<{id: string, label: string}>} [otherModes] - Other local categories to compare instantly using the cached profile.
 * @param {(modeId: string) => void} [onSelectMode]
 */
const AnimalMatchResults = ({ imageUrl, matches, heading = 'Your animal look-alike', otherModes = [], onSelectMode }) => {
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [showAllReasons, setShowAllReasons] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [exportNotice, setExportNotice] = useState('');
    const nativeShareSupported = canShareFiles();

    useEffect(() => {
        setSelectedIndex(0);
        setShowAllReasons(false);
        setExportNotice('');
    }, [matches]);

    if (!matches?.length) return null;
    const activeIndex = selectedIndex < matches.length ? selectedIndex : 0;
    const active = matches[activeIndex];
    const allReasons = active.matches || [];
    const visibleReasons = showAllReasons ? allReasons : allReasons.slice(0, MAX_REASON_CHIPS);
    const hiddenReasons = allReasons.length - visibleReasons.length;

    const buildCardBlob = async () => createMatchShareCard({
        userImage: imageUrl,
        matchImage: active.photo || null,
        matchEmoji: animalEmoji(active.type),
        matchName: active.name,
        subtitle: active.type,
        percent: active.percent,
        heading,
    });

    const slugFor = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'match';

    const handleDownloadCard = async () => {
        setExporting(true);
        setExportNotice('');
        try {
            const blob = await buildCardBlob();
            if (!blob) {
                setExportNotice('Could not create share card in this browser.');
                return;
            }
            downloadBlob(blob, `doppelverse-${slugFor(active.name)}.jpg`);
            setExportNotice('Share card downloaded.');
        } finally {
            setExporting(false);
        }
    };

    const handleShareCard = async () => {
        setExporting(true);
        setExportNotice('');
        try {
            const blob = await buildCardBlob();
            if (!blob) {
                setExportNotice('Could not create share card in this browser.');
                return;
            }
            const filename = `doppelverse-${slugFor(active.name)}.jpg`;
            const outcome = await shareImageBlob(blob, filename, {
                title: `${heading}: ${active.name}`,
                text: `I got a ${active.percent}% match with ${active.name} on Doppelverse!`,
            });
            if (outcome === 'shared') {
                setExportNotice('Share card shared.');
            } else if (outcome === 'unsupported') {
                downloadBlob(blob, filename);
                setExportNotice('Share card downloaded.');
            }
        } finally {
            setExporting(false);
        }
    };

    const handleSelectCandidate = (index) => {
        setSelectedIndex(index);
        setShowAllReasons(false);
        setExportNotice('');
    };

    const credit = active.photo ? parsePhotoCredit(active.photoCredit) : null;

    return (
        <Box id="animal-result-display">
            <Stack direction="row" alignItems="center" spacing={1} mb={0.25}>
                <Typography variant="overline" color="primary" fontWeight="bold">
                    {activeIndex === 0 ? 'Match Found' : `Runner-up #${activeIndex + 1}`}
                </Typography>
                {activeIndex > 0 && (
                    <Button size="small" onClick={() => handleSelectCandidate(0)} sx={{ py: 0, minHeight: 0, fontSize: '0.75rem' }}>
                        Back to #1
                    </Button>
                )}
            </Stack>
            <Typography variant="h5" fontWeight="bold" mb={2.5}>{heading}</Typography>

            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 2, mb: 2 }}>
                <Box>
                    <Box component="img" src={imageUrl} alt="Your uploaded photo" sx={{ width: '100%', height: { xs: 160, sm: 240 }, objectFit: 'cover', borderRadius: 2 }} />
                    <Typography align="center" fontWeight="bold" mt={0.5}>You</Typography>
                </Box>
                <Box>
                    <AnimalPhoto animal={active} height={{ xs: 160, sm: 240 }} emojiSize={72} />
                    <Typography align="center" fontWeight="bold" mt={0.5}>{active.name}</Typography>
                </Box>
            </Box>
            {credit && (
                <Typography variant="caption" color="text.secondary" display="block" textAlign="right" mb={1}>
                    Photo:{' '}
                    {credit.url ? (
                        <Link href={credit.url} target="_blank" rel="noopener noreferrer" underline="hover">
                            {credit.label}
                        </Link>
                    ) : credit.label}
                </Typography>
            )}

            <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" useFlexGap mb={1}>
                <Typography variant="h4" fontWeight="bold" color="secondary.main">{active.name}</Typography>
                <Chip label={active.type} size="small" />
            </Stack>
            <Box display="flex" alignItems="center" gap={2} mb={2}>
                <LinearProgress
                    variant="determinate"
                    value={active.percent}
                    aria-label={`${active.percent}% match`}
                    sx={{ flex: 1, height: 10, borderRadius: 5 }}
                />
                <Typography fontWeight="bold" color="primary" sx={{ minWidth: 72, textAlign: 'right' }}>{active.percent}% match</Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap mb={2.5}>
                {nativeShareSupported && (
                    <Button size="small" variant="contained" onClick={handleShareCard} disabled={exporting || !imageUrl}>
                        {exporting ? 'Preparing card…' : 'Share card'}
                    </Button>
                )}
                <Button size="small" variant="outlined" onClick={handleDownloadCard} disabled={exporting || !imageUrl}>
                    {exporting ? 'Preparing card…' : 'Download share card'}
                </Button>
                {exportNotice && <Typography variant="caption" color="text.secondary">{exportNotice}</Typography>}
            </Stack>

            {visibleReasons.length > 0 && (
                <Box mb={3}>
                    <Typography variant="subtitle2" fontWeight="bold" mb={1}>Why you match</Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {visibleReasons.map((reason) => (
                            <Chip key={`${reason.category}|${reason.feature}`} label={describeMatch(reason)} size="small" variant="outlined" />
                        ))}
                        {hiddenReasons > 0 && (
                            <Chip
                                label={`+${hiddenReasons} more`}
                                size="small"
                                clickable
                                color="primary"
                                variant="outlined"
                                onClick={() => setShowAllReasons(true)}
                            />
                        )}
                        {showAllReasons && allReasons.length > MAX_REASON_CHIPS && (
                            <Chip
                                label="Show less"
                                size="small"
                                clickable
                                variant="outlined"
                                onClick={() => setShowAllReasons(false)}
                            />
                        )}
                    </Stack>
                </Box>
            )}

            {matches.length > 1 && (
                <Box mb={2}>
                    <Typography variant="subtitle2" fontWeight="bold" mb={1}>
                        Top {matches.length} matches (click any to compare)
                    </Typography>
                    <Stack spacing={0.75}>
                        {matches.map((animal, index) => {
                            const isSelected = index === activeIndex;
                            return (
                                <Box
                                    key={animal.name}
                                    component="button"
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => handleSelectCandidate(index)}
                                    sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 1.5,
                                        width: '100%',
                                        p: 0.75,
                                        borderRadius: 2,
                                        border: '1px solid',
                                        borderColor: isSelected ? 'primary.main' : 'transparent',
                                        bgcolor: isSelected ? 'action.selected' : 'transparent',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        font: 'inherit',
                                        color: 'inherit',
                                        transition: 'background-color 140ms ease, border-color 140ms ease',
                                        '&:hover': { bgcolor: 'action.hover' },
                                    }}
                                >
                                    <Typography sx={{ width: 22 }} color={isSelected ? 'primary.main' : 'text.secondary'} fontWeight={isSelected ? 'bold' : 'normal'}>
                                        {index + 1}.
                                    </Typography>
                                    <AnimalPhoto animal={animal} height={44} emojiSize={28} sx={{ width: 44, flexShrink: 0 }} />
                                    <Box flex={1} minWidth={0}>
                                        <Typography fontWeight={isSelected ? 'bold' : 'medium'} noWrap>{animal.name}</Typography>
                                        <Typography variant="caption" color="text.secondary">{animal.type}</Typography>
                                    </Box>
                                    <Typography fontWeight="bold" color={isSelected ? 'primary.main' : 'text.secondary'}>{animal.percent}%</Typography>
                                </Box>
                            );
                        })}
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
