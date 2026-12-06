import React, { useState } from 'react';
import { Typography, Box, Button, Stack } from '@mui/material';
import { isPlainLeftClick, pairPath } from '../utils/routes.js';
import { canShareFiles, createAiMatchShareCard, downloadBlob, shareImageBlob } from '../utils/imageUtils.js';

// Result of an AI-themed match: private preview by default with opt-in publish to community.
const AiMatchResult = ({ result, votes, canVote, onVote, onPublish, onOpenPublished, publishing = false }) => {
    const [exporting, setExporting] = useState(false);
    const [exportNotice, setExportNotice] = useState('');
    const isPublished = Boolean(result.matchId);
    const nativeShareSupported = canShareFiles();

    const slug = (result.celebrityMatch || 'match').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'match';

    const buildCardBlob = () => createAiMatchShareCard({
        userImage: result.imageURL,
        matchName: result.celebrityMatch,
        themeName: result.themeName,
        analysis: result.analysis,
    });

    const handleDownloadCard = async () => {
        setExporting(true);
        setExportNotice('');
        try {
            const blob = await buildCardBlob();
            if (!blob) {
                setExportNotice('Could not create share card in this browser.');
                return;
            }
            downloadBlob(blob, `doppelverse-${slug}.jpg`);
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
            const filename = `doppelverse-${slug}.jpg`;
            const outcome = await shareImageBlob(blob, filename, {
                title: `My Doppelverse match: ${result.celebrityMatch}`,
                text: `Doppelverse matched me with ${result.celebrityMatch}!`,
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

    const handleViewPostClick = (event) => {
        if (!onOpenPublished || !isPlainLeftClick(event)) return;
        event.preventDefault();
        onOpenPublished();
    };

    return (
        <Box id="result-display" sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <Typography variant="overline" color="primary" fontWeight="bold">Match Found</Typography>
            <Typography variant="h5" fontWeight="bold" mb={2.5}>Meet your doppel</Typography>
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'minmax(180px, 0.75fr) minmax(0, 1.25fr)' },
                    gap: 3,
                    alignItems: 'center',
                    flex: 1,
                }}
            >
                <Box component="img" src={result.imageURL} alt="Your uploaded photo" sx={{ width: '100%', height: { xs: 280, sm: '100%' }, maxHeight: 360, minHeight: 240, objectFit: 'cover', borderRadius: 2 }} />
                <Box>
                    <Typography variant="body2" color="text.secondary">
                        Your look-alike in the <b style={{ color: '#7c3aed' }}>{result.themeName}</b> category is:
                    </Typography>
                    <Typography variant="h4" fontWeight="bold" color="secondary.main" mt={1} mb={2}>{result.celebrityMatch}</Typography>
                    <Typography color="text.secondary" sx={{ lineHeight: 1.7 }} mb={2.5}>{result.analysis}</Typography>

                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap mb={2.5}>
                        {nativeShareSupported && (
                            <Button size="small" variant="contained" onClick={handleShareCard} disabled={exporting || !result.imageURL}>
                                {exporting ? 'Preparing card…' : 'Share card'}
                            </Button>
                        )}
                        <Button size="small" variant="outlined" onClick={handleDownloadCard} disabled={exporting || !result.imageURL}>
                            {exporting ? 'Preparing card…' : 'Download share card'}
                        </Button>
                        {exportNotice && <Typography variant="caption" color="text.secondary">{exportNotice}</Typography>}
                    </Stack>

                    {!isPublished ? (
                        <Box bgcolor="grey.50" p={2} borderRadius={2} border={1} borderColor="divider">
                            <Typography fontWeight="bold" color="text.primary" mb={0.5}>
                                Like this match? Share it with the community!
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                                Right now this result is only visible to you. Publishing uploads your photo as a public post so others can vote and comment.
                            </Typography>
                            <Button
                                variant="contained"
                                color="primary"
                                onClick={onPublish}
                                disabled={!canVote || publishing}
                                sx={{ borderRadius: 5, fontWeight: 'bold' }}
                            >
                                {publishing ? 'Publishing…' : 'Publish to community'}
                            </Button>
                        </Box>
                    ) : (
                        <Box display="flex" flexDirection={{ xs: 'column', sm: 'row' }} alignItems={{ xs: 'stretch', sm: 'center' }} gap={2} bgcolor="grey.50" p={2} borderRadius={2} border={1} borderColor="divider">
                            <Box flex={1}>
                                <Typography fontWeight="bold" color="text.primary">Published to the community!</Typography>
                                <Typography variant="caption" color="text.secondary">Is this a great match?</Typography>
                            </Box>
                            <Stack direction="row" spacing={1} alignItems="center">
                                <Button
                                    component="a"
                                    href={pairPath(result.matchId)}
                                    onClick={handleViewPostClick}
                                    variant="outlined"
                                    size="small"
                                    sx={{ borderRadius: 5 }}
                                >
                                    View post
                                </Button>
                                <Button
                                    variant="contained"
                                    color="success"
                                    onClick={onVote}
                                    disabled={!canVote || votes > 0}
                                    sx={{
                                        borderRadius: 5,
                                        fontWeight: 'bold',
                                        ...(votes > 0 && {
                                            '&.Mui-disabled': {
                                                color: 'success.contrastText',
                                                bgcolor: 'success.main',
                                                opacity: 1,
                                            },
                                        }),
                                    }}
                                >
                                    {votes > 0 ? `👍 Voted (${votes})` : `👍 Vote Up (${votes})`}
                                </Button>
                            </Stack>
                        </Box>
                    )}
                </Box>
            </Box>
        </Box>
    );
};

export default AiMatchResult;
