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
import AiMatchResult from '../components/AiMatchResult.jsx';
import { ANIMAL_THEME_ID, CARTOON_THEME_ID, HISTORIC_THEME_ID, PAINTING_THEME_ID, PEOPLE_THEME_ID, STATUE_THEME_ID } from '../services/animalMatchService.js';
import { LOCAL_MODES } from './localModes.js';
import { useFirebase } from '../hooks/useFirebase.js';
import { Typography, Box, Divider, FormControl, InputLabel, Select, MenuItem, Button, Alert, CircularProgress, Card, CardContent } from '@mui/material';

// Cloud Function errors whose message is written for the user (the rest get a generic prefix).
const USER_FACING_ERROR_CODES = new Set([
    'functions/failed-precondition',
    'functions/resource-exhausted',
    'functions/invalid-argument',
    'functions/unauthenticated',
    'functions/unavailable',
]);

// --- Create Your Double Tab Component (AI Matcher) ---
const CreateDoubleTab = ({ db, userId, authReady }) => {
    const [votes, setVotes] = useState(0);
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [animalResult, setAnimalResult] = useState(null);
    const [themeId, setThemeId] = useState('celebrity');
    const previewUrl = useObjectUrl(file);
    const localMode = LOCAL_MODES[themeId];
    const { recordReaction } = useFirebase();

    const runLocalMode = useCallback(async (targetModeId) => {
        const mode = LOCAL_MODES[targetModeId];
        if (!mode || !file || !userId) return;
        setThemeId(targetModeId);
        setLoading(true);
        setError(null);
        setResult(null);
        try {
            const { matches } = await mode.find(functions, file);
            setAnimalResult({ matches, heading: mode.heading, modeId: targetModeId });
        } catch (err) {
            console.error('AI Matcher Operation failed:', err);
            setError(USER_FACING_ERROR_CODES.has(err.code) ? err.message : `Error finding doppel. Details: ${err.message}`);
        } finally {
            setLoading(false);
        }
    }, [file, userId]);

    const otherLocalModes = animalResult
        ? Object.entries(LOCAL_MODES)
            .filter(([id]) => id !== animalResult.modeId)
            .map(([id, mode]) => ({ id, label: mode.chipLabel }))
        : [];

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
                setAnimalResult({ matches, heading: localMode.heading, modeId: themeId });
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
            setResult({
                imageURL: previewUrl,
                themeId,
                themeName: theme.name,
                celebrityMatch: aiResult.celebrityMatch,
                analysis: aiResult.analysis,
                aiResult,
                sourceFile: file,
                matchId: null,
            });
            setVotes(0);

        } catch (err) {
            console.error("AI Matcher Operation failed:", err);
            setError(USER_FACING_ERROR_CODES.has(err.code) ? err.message : `Error finding doppel. Details: ${err.message}`);
        } finally {
            setLoading(false);
        }
    }, [file, themeId, localMode, userId, previewUrl]);

    const handlePublishResult = useCallback(async () => {
        if (!result || result.matchId || !result.sourceFile || !userId || publishing) return;
        setPublishing(true);
        setError(null);
        let uploadedImage = null;
        try {
            uploadedImage = await uploadMatchImage(storage, userId, result.sourceFile, 'ai-input');
            const matchId = await saveNewMatch(db, userId, authReady, {
                themeId: result.themeId,
                celebrityMatch: result.celebrityMatch,
                analysis: result.analysis,
                imageUrl: uploadedImage.url,
                thumbUrl: uploadedImage.thumbUrl,
                storagePath: uploadedImage.storagePath,
                thumbPath: uploadedImage.thumbPath,
                featureProfile: result.aiResult?.featureProfile,
                featureEmbedding: result.aiResult?.featureEmbedding,
                featureModel: result.aiResult?.featureModel,
            });
            setResult((current) => current ? {
                ...current,
                imageURL: current.imageURL || uploadedImage.url,
                matchId,
            } : current);
        } catch (saveError) {
            if (uploadedImage) {
                await deleteUploadedMatchImage(storage, uploadedImage);
            }
            console.error("Publishing AI match failed:", saveError);
            setError(`Error publishing doppel. Details: ${saveError.message}`);
        } finally {
            setPublishing(false);
        }
    }, [authReady, db, publishing, result, userId]);

    const handleVoteUp = useCallback(async () => {
        if (!result?.matchId || votes > 0) return;
        const voteResult = await handleVote(db, userId, result.matchId);
        if (voteResult.success) {
            setVotes(voteResult.newVotes);
            recordReaction?.(result.matchId, 'up');
        }
    }, [db, userId, result, votes, recordReaction]);

    return (
        <Box>
            <Typography variant="h4" component="h1" fontWeight="bold" color="text.primary" mb={2}>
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
                        <PhotoPrivacyNotice mode={localMode ? 'analyze' : 'aiPreview'} />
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
                        <AnimalMatchResults
                            imageUrl={previewUrl}
                            matches={animalResult.matches}
                            heading={animalResult.heading}
                            otherModes={otherLocalModes}
                            onSelectMode={runLocalMode}
                        />
                    )}
                    {result && (
                        <AiMatchResult
                            result={result}
                            votes={votes}
                            canVote={Boolean(userId)}
                            onVote={handleVoteUp}
                            onPublish={handlePublishResult}
                            publishing={publishing}
                        />
                    )}
                    </CardContent>
                </Card>
            </Box>
        </Box>
    );
}

export default CreateDoubleTab;
