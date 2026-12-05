import React, { useState, useCallback } from 'react';
import { saveNewMatch, handleVote, THEMES } from '../utils/firestoreUtils.js';
import { fileToGenerativePart } from '../utils/apiUtils.js';
import { httpsCallable } from 'firebase/functions';
import { functions, storage } from '../firebaseConfig.js';
import { deleteUploadedMatchImage, uploadMatchImage } from '../utils/storageUtils.js';
import { AI_IMAGE_MAX_DIMENSION, resizeImage } from '../utils/imageUtils.js';
import { useObjectUrl } from '../hooks/useObjectUrl.js';
import AnimalMatchResults from '../components/AnimalMatchResults.jsx';
import PhotoPrivacyNotice from '../components/PhotoPrivacyNotice.jsx';
import { ANIMAL_THEME_ID, CARTOON_THEME_ID, HISTORIC_THEME_ID, PAINTING_THEME_ID, PEOPLE_THEME_ID, STATUE_THEME_ID, findAnimalMatches, findCartoonMatches, findHistoricFigureMatches, findPaintingMatches, findPeopleMatches, findStatueMatches } from '../services/animalMatchService.js';
import { Typography, Box, Divider, FormControl, InputLabel, Select, MenuItem, Button, Alert, CircularProgress, Card, CardContent } from '@mui/material';

// Cloud Function errors whose message is written for the user (the rest get a generic prefix).
const USER_FACING_ERROR_CODES = new Set([
    'functions/failed-precondition',
    'functions/resource-exhausted',
    'functions/invalid-argument',
    'functions/unauthenticated',
    'functions/unavailable',
]);

// Local-scoring modes: describe the face once, rank it against a static profile list, save nothing.
const LOCAL_MODES = {
    [ANIMAL_THEME_ID]: {
        find: findAnimalMatches,
        heading: 'Your animal look-alike',
        loadingTitle: 'Finding your animal look-alike...',
        loadingText: 'Describing your facial features and comparing them with the animals.',
    },
    [PEOPLE_THEME_ID]: {
        find: findPeopleMatches,
        heading: 'Your known-people look-alike',
        loadingTitle: 'Finding your look-alike...',
        loadingText: 'Describing your facial features and comparing them with the known people.',
    },
    [CARTOON_THEME_ID]: {
        find: findCartoonMatches,
        heading: 'Your cartoon look-alike',
        loadingTitle: 'Finding your cartoon look-alike...',
        loadingText: 'Describing your facial features and comparing them with the cartoons.',
    },
    [STATUE_THEME_ID]: {
        find: findStatueMatches,
        heading: 'Your statue look-alike',
        loadingTitle: 'Finding your statue look-alike...',
        loadingText: 'Describing your facial features and comparing them with the famous statues.',
    },
    [PAINTING_THEME_ID]: {
        find: findPaintingMatches,
        heading: 'Your painting look-alike',
        loadingTitle: 'Finding your painting look-alike...',
        loadingText: 'Describing your facial features and comparing them with the famous paintings.',
    },
    [HISTORIC_THEME_ID]: {
        find: findHistoricFigureMatches,
        heading: 'Your historic figure look-alike',
        loadingTitle: 'Finding your historic figure look-alike...',
        loadingText: 'Describing your facial features and comparing them with historic figures.',
    },
};

// --- Create Your Double Tab Component (AI Matcher) ---
const CreateDoubleTab = ({ db, userId, authReady }) => {
    const [votes, setVotes] = useState(0);
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [animalResult, setAnimalResult] = useState(null);
    const [themeId, setThemeId] = useState('celebrity');
    const previewUrl = useObjectUrl(file);
    const localMode = LOCAL_MODES[themeId];

    const handleFindDouble = useCallback(async () => {
        if (!file || !userId) {
            setError(userId ? "Please select an image." : "Please sign in before finding a doppel.");
            return;
        }
        setLoading(true);
        setError(null);
        setResult(null);
        setAnimalResult(null);

        try {
            // Local modes: describe the face, score it locally, and show the result without saving anything.
            if (localMode) {
                const { matches } = await localMode.find(functions, file);
                setAnimalResult({ matches, heading: localMode.heading });
                return;
            }

            const aiImage = await resizeImage(file, { maxDimension: AI_IMAGE_MAX_DIMENSION });
            const imagePart = await fileToGenerativePart(aiImage);
            const theme = THEMES[themeId];
            const findDoppel = httpsCallable(functions, 'findDoppel');
            const apiResponse = await findDoppel({
                themeId,
                imageBase64: imagePart.inlineData.data,
                mimeType: imagePart.inlineData.mimeType,
            });
            const aiResult = apiResponse.data;
            const uploadedImage = await uploadMatchImage(storage, userId, file, 'ai-input');
            try {
                const matchId = await saveNewMatch(db, userId, authReady, {
                    themeId,
                    celebrityMatch: aiResult.celebrityMatch,
                    analysis: aiResult.analysis,
                    imageUrl: uploadedImage.url,
                    thumbUrl: uploadedImage.thumbUrl,
                    storagePath: uploadedImage.storagePath,
                    featureProfile: aiResult.featureProfile,
                    featureEmbedding: aiResult.featureEmbedding,
                    featureModel: aiResult.featureModel,
                });

                setResult({
                    imageURL: previewUrl || uploadedImage.url,
                    themeName: theme.name,
                    celebrityMatch: aiResult.celebrityMatch,
                    analysis: aiResult.analysis,
                    matchId: matchId,
                });
                setVotes(0);
            } catch (saveError) {
                await deleteUploadedMatchImage(storage, uploadedImage);
                throw saveError;
            }

        } catch (err) {
            console.error("AI Matcher Operation failed:", err);
            setError(USER_FACING_ERROR_CODES.has(err.code) ? err.message : `Error finding doppel. Details: ${err.message}`);
        } finally {
            setLoading(false);
        }
    }, [file, authReady, themeId, localMode, db, userId, previewUrl]);

    const handleVoteUp = useCallback(async () => {
        if (!result || votes > 1) return;
        const voteResult = await handleVote(db, userId, result.matchId);
        if (voteResult.success) {
            setVotes(voteResult.newVotes);
        }
    }, [db, userId, result, votes]);

    return (
        <Box>
            <Typography variant="h4" fontWeight="bold" color="text.primary" mb={2}>
                Create Your Doppel
            </Typography>
            <Typography variant="body1" color="text.secondary" mb={3}>
                Upload your photo and see which celebrity, theme or animal you look like!
            </Typography>
            <Divider sx={{ mb: 3 }} />
            {!userId && <Alert severity="info" sx={{ mb: 3 }}>Sign in to use the AI matcher and save your result.</Alert>}

            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'minmax(280px, 0.8fr) minmax(0, 1.5fr)' },
                    gap: 3,
                    alignItems: 'stretch',
                }}
            >
                <Card variant="outlined" sx={{ borderRadius: 3, boxShadow: 0, overflow: 'visible' }}>
                    <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
                        <Typography variant="h6" fontWeight="bold">1. Choose Your Match Type</Typography>
                        <Typography variant="body2" color="text.secondary" mb={2.5}>
                            Select the category used to search for your closest look-alike.
                        </Typography>
                        <FormControl fullWidth sx={{ mb: 3 }}>
                            <InputLabel id="themeSelector-label">Choose a Theme</InputLabel>
                            <Select
                                labelId="themeSelector-label"
                                id="themeSelector"
                                value={themeId}
                                label="Choose a Theme"
                                onChange={e => { setThemeId(e.target.value); setResult(null); setAnimalResult(null); setError(null); }}
                            >
                                <MenuItem value={ANIMAL_THEME_ID}>🐾 Animal look-alike (dogs, cats, dinosaurs…)</MenuItem>
                                <MenuItem value={PEOPLE_THEME_ID}>🧑 Known people look-alike</MenuItem>
                                <MenuItem value={CARTOON_THEME_ID}>🎨 Cartoon look-alike (public-domain characters)</MenuItem>
                                <MenuItem value={STATUE_THEME_ID}>🗿 Statue look-alike (famous sculptures)</MenuItem>
                                <MenuItem value={PAINTING_THEME_ID}>🖼️ Painting look-alike (famous paintings)</MenuItem>
                                <MenuItem value={HISTORIC_THEME_ID}>🏛️ Historic figure look-alike (died 70+ years ago)</MenuItem>
                                {Object.entries(THEMES).filter(([, theme]) => theme.aiEnabled).map(([id, theme]) => (
                                    <MenuItem key={id} value={id}>{theme.name}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                        <Typography variant="h6" fontWeight="bold">2. Add Your Photo</Typography>
                        <Typography variant="body2" color="text.secondary" mb={2}>
                            A clear, front-facing photo gives the best result.
                        </Typography>
                        <PhotoPrivacyNotice mode={localMode ? 'analyze' : 'save'} />
                        <Button variant="outlined" component="label" fullWidth sx={{ py: 1.25 }}>
                            {file ? 'Replace Photo' : 'Upload Your Photo'}
                            <input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={e => { setFile(e.target.files?.[0] || null); setError(null); setResult(null); setAnimalResult(null); }} />
                        </Button>
                        <Typography variant="caption" color={file ? 'text.primary' : 'text.secondary'} display="block" mt={1} noWrap>
                            {file?.name || 'JPEG, PNG or WebP'}
                        </Typography>
                        <Box
                            sx={{
                                height: 240,
                                mt: 2,
                                mb: 3,
                                overflow: 'hidden',
                                borderRadius: 2,
                                bgcolor: 'grey.50',
                                border: '1px solid',
                                borderColor: 'divider',
                                display: 'grid',
                                placeItems: 'center',
                            }}
                        >
                            {previewUrl ? (
                                <Box component="img" src={previewUrl} alt="Your uploaded photo" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                                <Typography variant="body2" color="text.secondary">Photo preview</Typography>
                            )}
                        </Box>
                        <Button
                            variant="contained"
                            color="primary"
                            fullWidth
                            sx={{ py: 1.5, fontWeight: 'bold', minHeight: 48 }}
                            onClick={handleFindDouble}
                            disabled={!file || loading || !authReady || !userId}
                        >
                            {loading ? 'Finding Doppel...' : 'Find My Doppel'}
                        </Button>
                    </CardContent>
                </Card>
                <Card variant="outlined" sx={{ borderRadius: 3, boxShadow: 0, minHeight: 260 }}>
                    <CardContent sx={{ boxSizing: 'border-box', minHeight: '100%', p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } }, display: 'flex', flexDirection: 'column' }}>
                    {loading && (
                        <Box display="flex" flexDirection="column" alignItems="center" justifyContent="center" flex={1} py={6} textAlign="center">
                            <CircularProgress sx={{ mb: 2 }} />
                            <Typography color="primary" fontWeight="bold">{localMode ? localMode.loadingTitle : 'Finding your doppel...'}</Typography>
                            <Typography variant="body2" color="text.secondary" mt={1}>
                                {localMode
                                    ? localMode.loadingText
                                    : 'Comparing the photo and preparing an explanation.'}
                            </Typography>
                        </Box>
                    )}
                    {error && (
                        <Alert severity="error" sx={{ mb: 3 }}>{error}</Alert>
                    )}
                    {!loading && !error && !result && !animalResult && (
                        <Box display="flex" flexDirection="column" alignItems="center" justifyContent="center" flex={1} py={6} textAlign="center">
                            <Typography variant="h6" fontWeight="bold" mb={1}>Your result will appear here</Typography>
                            <Typography variant="body2" color="text.secondary" maxWidth={420}>
                                Choose a theme and upload a photo, then let Doppelverse find your closest match.
                            </Typography>
                        </Box>
                    )}
                    {animalResult && !loading && (
                        <AnimalMatchResults imageUrl={previewUrl} matches={animalResult.matches} heading={animalResult.heading} />
                    )}
                    {result && (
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
                                    <Typography color="text.secondary" sx={{ lineHeight: 1.7 }} mb={3}>{result.analysis}</Typography>
                                    <Box display="flex" flexDirection={{ xs: 'column', sm: 'row' }} alignItems={{ xs: 'stretch', sm: 'center' }} gap={2} bgcolor="grey.50" p={2} borderRadius={2} border={1} borderColor="divider">
                                        <Typography fontWeight="bold" color="text.primary" flex={1}>Is this a great match?</Typography>
                                        <Button
                                            variant="contained"
                                            color="success"
                                            onClick={handleVoteUp}
                                            disabled={!userId || votes > 0}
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
                                    </Box>
                                </Box>
                            </Box>
                        </Box>
                    )}
                    </CardContent>
                </Card>
            </Box>
        </Box>
    );
}

export default CreateDoubleTab;
