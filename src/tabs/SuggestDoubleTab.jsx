import React, { useState, useCallback, useEffect } from 'react';
import { buildKnownPeople, saveUserSuggestedMatch, THEMES } from '../utils/firestoreUtils.js';
import { fetchRecentMatches } from '../utils/matchQueries.js';
import { storage } from '../firebaseConfig.js';
import { deleteUploadedMatchImage, uploadMatchImage } from '../utils/storageUtils.js';
import PersonPicker from '../components/PersonPicker.jsx';
import PhotoPrivacyNotice from '../components/PhotoPrivacyNotice.jsx';
import { Box, Typography, Divider, Card, CardContent, TextField, Button, FormControl, InputLabel, Select, MenuItem, Alert, CircularProgress } from '@mui/material';

const emptyDetails = () => ({ knownFor: '', referenceUrl: '', tags: '' });
const parseTags = (tags) => tags.split(',').map(tag => tag.trim()).filter(Boolean);

const SuggestDoubleTab = ({ db, userId, authReady }) => {
    const [firstName, setFirstName] = useState('');
    const [secondName, setSecondName] = useState('');
    const [fileA, setFileA] = useState(null);
    const [fileB, setFileB] = useState(null);
    const [imageA, setImageA] = useState('');
    const [imageB, setImageB] = useState('');
    const [firstDetails, setFirstDetails] = useState(emptyDetails);
    const [secondDetails, setSecondDetails] = useState(emptyDetails);
    const [description, setDescription] = useState('');
    const [tags, setTags] = useState('');
    const [themeId, setThemeId] = useState('celebrity');
    const [people, setPeople] = useState([]);
    const [lookupLoading, setLookupLoading] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);

    const [peopleVersion, setPeopleVersion] = useState(0);

    // One-off read of existing people for the name suggestions; refreshed after a successful submit.
    useEffect(() => {
        if (!db) return undefined;
        let cancelled = false;

        fetchRecentMatches(db)
            .then((matches) => {
                if (!cancelled) setPeople(buildKnownPeople(matches));
            })
            .catch((lookupError) => {
                if (cancelled) return;
                console.error('Failed to load existing people:', lookupError);
                setError('Existing names could not be loaded. You can still enter a new person.');
            })
            .finally(() => {
                if (!cancelled) setLookupLoading(false);
            });

        return () => { cancelled = true; };
    }, [db, peopleVersion]);

    const canSubmit = Boolean(
        firstName.trim() &&
        secondName.trim() &&
        (fileA || imageA) &&
        (fileB || imageB) &&
        description.trim() &&
        authReady &&
        userId &&
        !loading
    );

    const handleSubmitDouble = useCallback(async () => {
        if (!canSubmit) return;

        setLoading(true);
        setError(null);
        setSuccess(false);
        const uploadedImages = [];

        try {
            let firstImageUrl = imageA;
            let secondImageUrl = imageB;
            const thumbnails = {};

            if (fileA) {
                const uploaded = await uploadMatchImage(storage, userId, fileA, 'person-one');
                uploadedImages.push(uploaded);
                firstImageUrl = uploaded.url;
                thumbnails.famous = uploaded.thumbUrl;
            }
            if (fileB) {
                const uploaded = await uploadMatchImage(storage, userId, fileB, 'person-two');
                uploadedImages.push(uploaded);
                secondImageUrl = uploaded.url;
                thumbnails.candidate = uploaded.thumbUrl;
            }

            const firstPerson = {
                name: firstName.trim(),
                knownFor: firstDetails.knownFor.trim(),
                referenceUrl: firstDetails.referenceUrl.trim(),
                tags: parseTags(firstDetails.tags),
            };
            const secondPerson = {
                name: secondName.trim(),
                knownFor: secondDetails.knownFor.trim(),
                referenceUrl: secondDetails.referenceUrl.trim(),
                tags: parseTags(secondDetails.tags),
            };
            const matchId = await saveUserSuggestedMatch(
                db,
                userId,
                authReady,
                firstPerson,
                secondPerson,
                secondImageUrl,
                firstImageUrl,
                themeId,
                tags,
                description,
                thumbnails
            );

            if (!matchId) throw new Error('Failed to save match data. Check Firestore write permissions.');

            setSuccess(true);
            setPeopleVersion(version => version + 1);
            setFileA(null);
            setFileB(null);
            setImageA('');
            setImageB('');
            setFirstName('');
            setSecondName('');
            setFirstDetails(emptyDetails());
            setSecondDetails(emptyDetails());
            setDescription('');
            setTags('');
            setThemeId('celebrity');
        } catch (submissionError) {
            await Promise.allSettled(uploadedImages.map(image => deleteUploadedMatchImage(storage, image)));
            console.error('User Submitter Operation failed:', submissionError);
            setError(`Submission Error. Details: ${submissionError.message}`);
        } finally {
            setLoading(false);
        }
    }, [authReady, canSubmit, db, description, fileA, fileB, firstDetails, firstName, imageA, imageB, secondDetails, secondName, tags, themeId, userId]);

    return (
        <Box component="form" onSubmit={(event) => { event.preventDefault(); handleSubmitDouble(); }}>
            <Typography variant="h4" fontWeight="bold" color="text.primary" mb={2}>
                Suggest a Doppel
            </Typography>
            <Typography variant="body1" color="text.secondary" mb={3}>
                Find or add both people, then tell the community why they look alike.
            </Typography>
            <Divider sx={{ mb: 3 }} />
            {!userId && <Alert severity="info" sx={{ mb: 3 }}>Sign in to submit a doppel.</Alert>}
            <PhotoPrivacyNotice mode="publish" sx={{ mb: 3 }} />
            {lookupLoading && <Alert severity="info" sx={{ mb: 3 }}>Loading existing people…</Alert>}

            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
                    gap: 3,
                    alignItems: 'stretch',
                }}
            >
                <PersonPicker
                    position={1}
                    name={firstName}
                    file={fileA}
                    selectedImageUrl={imageA}
                    details={firstDetails}
                    people={people}
                    onNameChange={setFirstName}
                    onFileChange={setFileA}
                    onImageChange={setImageA}
                    onDetailsChange={setFirstDetails}
                />
                <PersonPicker
                    position={2}
                    name={secondName}
                    file={fileB}
                    selectedImageUrl={imageB}
                    details={secondDetails}
                    people={people}
                    onNameChange={setSecondName}
                    onFileChange={setFileB}
                    onImageChange={setImageB}
                    onDetailsChange={setSecondDetails}
                />
            </Box>

            <Card variant="outlined" sx={{ mt: 3, borderRadius: 3, boxShadow: 0 }}>
                <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
                    <Typography variant="h6" fontWeight="bold" mb={0.5}>Match Details</Typography>
                    <Typography variant="body2" color="text.secondary" mb={2.5}>
                        These details apply to the pair.
                    </Typography>
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                            gap: 2.5,
                        }}
                    >
                        <FormControl fullWidth>
                            <InputLabel id="suggest-theme-label">Primary Category</InputLabel>
                            <Select labelId="suggest-theme-label" value={themeId} label="Primary Category" onChange={(event) => setThemeId(event.target.value)}>
                                {Object.entries(THEMES).map(([id, theme]) => (
                                    <MenuItem key={id} value={id}>{theme.name}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                        <TextField
                            label="Related Tags"
                            value={tags}
                            onChange={(event) => setTags(event.target.value)}
                            fullWidth
                            placeholder="Football, Portugal, Funny"
                            helperText="Separate tags with commas."
                        />
                        <TextField
                            label="Why are they a great match?"
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                            fullWidth
                            multiline
                            minRows={4}
                            placeholder="Describe the features or details that make this a convincing doppel..."
                            required
                            sx={{ gridColumn: { sm: '1 / -1' } }}
                        />
                    </Box>
                </CardContent>
            </Card>

            <Button type="submit" variant="contained" size="large" fullWidth sx={{ mt: 3, py: 1.5, fontWeight: 'bold' }} disabled={!canSubmit}>
                {loading ? 'Submitting…' : 'Submit Doppel for Voting'}
            </Button>

            {loading && (
                <Box textAlign="center" py={4}>
                    <CircularProgress />
                    <Typography color="primary" fontWeight="bold" mt={2}>Submitting your match to the community…</Typography>
                </Box>
            )}
            {error && <Alert severity="error" sx={{ mt: 3 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mt: 3 }}>Your doppel has been submitted and is ready for voting.</Alert>}
        </Box>
    );
};

export default SuggestDoubleTab;
