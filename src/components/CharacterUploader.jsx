import React, { useEffect, useMemo, useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import {
    Accordion,
    AccordionDetails,
    AccordionSummary,
    Alert,
    Box,
    Button,
    Card,
    CardContent,
    Chip,
    Divider,
    FormControl,
    InputLabel,
    MenuItem,
    Select,
    Stack,
    TextField,
    Typography,
} from '@mui/material';
import { db as defaultDb, storage } from '../firebaseConfig.js';
import { useObjectUrl } from '../hooks/useObjectUrl.js';
import {
    MAX_INPUT_IMAGE_BYTES,
    deleteUploadedMatchImage,
    uploadCharacterImage,
    validateImage,
} from '../utils/storageUtils.js';

const CHARACTER_TYPES = [
    'Human',
    'Cartoon',
    'Dog Breed',
    'Cat Breed',
    'Dinosaur',
    'Statue',
    'Painting',
    'Historic Figure',
    'Other Animals',
];

const MAX_VALUES_PER_FEATURE = 2;

function countSelectedFeatures(features) {
    return Object.values(features).reduce((total, subFeatures) => total + Object.keys(subFeatures).length, 0);
}

function CharacterUploader({ db = defaultDb, userId }) {
    const [name, setName] = useState('');
    const [type, setType] = useState('Human');
    const [photo, setPhoto] = useState(null);
    const [photoCredit, setPhotoCredit] = useState('');
    const [features, setFeatures] = useState({});
    const [vocabulary, setVocabulary] = useState(null);
    const [vocabularyError, setVocabularyError] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [error, setError] = useState(null);
    const [successMessage, setSuccessMessage] = useState('');
    const previewUrl = useObjectUrl(photo);

    useEffect(() => {
        if (!userId || typeof fetch !== 'function') return undefined;
        let cancelled = false;

        fetch('/characterization_map.json')
            .then((response) => {
                if (!response.ok) throw new Error(`Status ${response.status}`);
                return response.json();
            })
            .then((data) => {
                if (!cancelled && data && typeof data === 'object') {
                    setVocabulary(data);
                    setVocabularyError(false);
                }
            })
            .catch(() => {
                if (!cancelled) setVocabularyError(true);
            });

        return () => {
            cancelled = true;
        };
    }, [userId]);

    const selectedFeatureCount = useMemo(() => countSelectedFeatures(features), [features]);

    const handleFileChange = (event) => {
        const selectedPhoto = event.target.files?.[0];
        if (!selectedPhoto) return;
        try {
            validateImage(selectedPhoto, MAX_INPUT_IMAGE_BYTES);
            setPhoto(selectedPhoto);
            setError(null);
            setSuccessMessage('');
        } catch (validationError) {
            setPhoto(null);
            setError(validationError.message);
        }
    };

    const toggleFeatureValue = (category, subFeature, value) => {
        setFeatures((current) => {
            const existingCategory = current[category] || {};
            const existingValues = existingCategory[subFeature] || [];
            const nextValues = existingValues.includes(value)
                ? existingValues.filter((item) => item !== value)
                : [...existingValues, value].slice(-MAX_VALUES_PER_FEATURE);

            const nextCategory = { ...existingCategory };
            if (nextValues.length > 0) {
                nextCategory[subFeature] = nextValues;
            } else {
                delete nextCategory[subFeature];
            }

            const nextFeatures = { ...current };
            if (Object.keys(nextCategory).length > 0) {
                nextFeatures[category] = nextCategory;
            } else {
                delete nextFeatures[category];
            }
            return nextFeatures;
        });
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        const trimmedName = name.trim();
        if (!trimmedName || !photo) {
            setError('Name and photo are required.');
            return;
        }

        setIsUploading(true);
        setError(null);
        setSuccessMessage('');
        let uploaded = null;

        try {
            uploaded = await uploadCharacterImage(storage, type, photo);
            const now = serverTimestamp();
            const docRef = await addDoc(collection(db, 'characters'), {
                name: trimmedName,
                type,
                photo: uploaded.url,
                ...(uploaded.thumbUrl ? { photoThumb: uploaded.thumbUrl } : {}),
                storagePath: uploaded.storagePath,
                photo_credit: photoCredit.trim(),
                features,
                createdBy: userId || null,
                updatedBy: userId || null,
                createdAt: now,
                updatedAt: now,
            });

            setSuccessMessage(`Successfully uploaded ${trimmedName}! Document ID: ${docRef.id}`);
            setName('');
            setType('Human');
            setPhoto(null);
            setPhotoCredit('');
            setFeatures({});
        } catch (err) {
            if (uploaded) {
                await deleteUploadedMatchImage(storage, uploaded);
            }
            setError(`Upload failed: ${err.message}`);
            console.error(err);
        } finally {
            setIsUploading(false);
        }
    };

    if (!userId) {
        return <Alert severity="warning">Please log in to upload characters.</Alert>;
    }

    const canSubmit = Boolean(name.trim() && photo && !isUploading);

    return (
        <Box component="form" onSubmit={handleSubmit}>
            <Typography variant="h4" component="h1" fontWeight="bold" color="text.primary" mb={1}>
                Upload New Character
            </Typography>
            <Typography variant="body1" color="text.secondary" mb={3}>
                Add a character photo and optional facial features to the database. Photos are automatically resized and thumbnailed before upload.
            </Typography>
            <Divider sx={{ mb: 3 }} />

            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'minmax(280px, 0.9fr) minmax(0, 1.1fr)' },
                    gap: 3,
                    alignItems: 'start',
                }}
            >
                <Card variant="outlined" sx={{ borderRadius: 3, boxShadow: 0 }}>
                    <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
                        <Typography variant="h6" fontWeight="bold" mb={2}>Character Details</Typography>
                        <Stack spacing={2.5}>
                            <TextField
                                label="Name"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                required
                                fullWidth
                                placeholder="e.g. Golden Retriever or Frida Kahlo"
                            />
                            <FormControl fullWidth>
                                <InputLabel id="character-type-label">Type</InputLabel>
                                <Select
                                    labelId="character-type-label"
                                    value={type}
                                    label="Type"
                                    onChange={(event) => setType(event.target.value)}
                                >
                                    {CHARACTER_TYPES.map((option) => (
                                        <MenuItem key={option} value={option}>{option}</MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                            <TextField
                                label="Photo Credit"
                                value={photoCredit}
                                onChange={(event) => setPhotoCredit(event.target.value)}
                                fullWidth
                                placeholder="https://commons.wikimedia.org/... or author credit"
                                helperText="Optional source link or attribution."
                            />

                            <Box>
                                <Button variant="outlined" component="label" fullWidth sx={{ py: 1.25 }}>
                                    {photo ? 'Replace Photo' : 'Choose Photo'}
                                    <input
                                        type="file"
                                        hidden
                                        accept="image/png,image/jpeg,image/webp"
                                        onChange={handleFileChange}
                                    />
                                </Button>
                                <Typography variant="caption" color={photo ? 'text.primary' : 'text.secondary'} display="block" mt={1} noWrap>
                                    {photo?.name || 'JPEG, PNG or WebP (resized to 1600px max)'}
                                </Typography>
                                <Box
                                    sx={{
                                        height: 220,
                                        mt: 1.5,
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
                                        <Box
                                            component="img"
                                            src={previewUrl}
                                            alt={name ? `${name} preview` : 'Character photo preview'}
                                            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                        />
                                    ) : (
                                        <Typography variant="body2" color="text.secondary">Photo preview</Typography>
                                    )}
                                </Box>
                            </Box>
                        </Stack>
                    </CardContent>
                </Card>

                <Card variant="outlined" sx={{ borderRadius: 3, boxShadow: 0 }}>
                    <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
                        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} mb={1}>
                            <Stack direction="row" alignItems="center" spacing={1}>
                                <Typography variant="h6" fontWeight="bold">Facial Features</Typography>
                                <Chip
                                    size="small"
                                    color={selectedFeatureCount > 0 ? 'primary' : 'default'}
                                    label={`${selectedFeatureCount} selected`}
                                />
                            </Stack>
                            {selectedFeatureCount > 0 && (
                                <Button size="small" onClick={() => setFeatures({})}>Clear</Button>
                            )}
                        </Stack>
                        <Typography variant="body2" color="text.secondary" mb={2}>
                            Optional. Pick up to {MAX_VALUES_PER_FEATURE} values per feature from the shared matching vocabulary.
                        </Typography>

                        {vocabularyError && (
                            <Alert severity="info">Feature vocabulary could not be loaded. You can still upload the character without features.</Alert>
                        )}
                        {!vocabulary && !vocabularyError && (
                            <Typography variant="body2" color="text.secondary">Loading feature vocabulary…</Typography>
                        )}
                        {vocabulary && (
                            <Box sx={{ maxHeight: 460, overflowY: 'auto', pr: 0.5 }}>
                                {Object.entries(vocabulary).map(([category, subFeatures]) => {
                                    const categoryCount = Object.keys(features[category] || {}).length;
                                    return (
                                        <Accordion key={category} disableGutters variant="outlined" sx={{ mb: 1, '&:before': { display: 'none' } }}>
                                            <AccordionSummary expandIcon={<span aria-hidden="true">▾</span>}>
                                                <Stack direction="row" alignItems="center" spacing={1}>
                                                    <Typography variant="subtitle2" fontWeight="bold">{category}</Typography>
                                                    {categoryCount > 0 && <Chip size="small" color="primary" label={categoryCount} />}
                                                </Stack>
                                            </AccordionSummary>
                                            <AccordionDetails>
                                                <Stack spacing={1.5}>
                                                    {Object.entries(subFeatures).map(([subFeature, values]) => {
                                                        const selectedValues = features[category]?.[subFeature] || [];
                                                        return (
                                                            <Box key={subFeature}>
                                                                <Typography variant="caption" color="text.secondary" fontWeight="bold" display="block" mb={0.5}>
                                                                    {subFeature}
                                                                </Typography>
                                                                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                                                                    {values.map((value) => {
                                                                        const isSelected = selectedValues.includes(value);
                                                                        return (
                                                                            <Chip
                                                                                key={value}
                                                                                label={value}
                                                                                size="small"
                                                                                clickable
                                                                                color={isSelected ? 'primary' : 'default'}
                                                                                variant={isSelected ? 'filled' : 'outlined'}
                                                                                aria-pressed={isSelected}
                                                                                onClick={() => toggleFeatureValue(category, subFeature, value)}
                                                                            />
                                                                        );
                                                                    })}
                                                                </Stack>
                                                            </Box>
                                                        );
                                                    })}
                                                </Stack>
                                            </AccordionDetails>
                                        </Accordion>
                                    );
                                })}
                            </Box>
                        )}
                    </CardContent>
                </Card>
            </Box>

            <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={!canSubmit}
                sx={{ mt: 3, py: 1.5, fontWeight: 'bold' }}
            >
                {isUploading ? 'Uploading…' : 'Upload Character'}
            </Button>

            {successMessage && <Alert severity="success" sx={{ mt: 2 }}>{successMessage}</Alert>}
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        </Box>
    );
}

export default CharacterUploader;
