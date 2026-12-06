import React, { useMemo, useState } from 'react';
import { Autocomplete, Alert, Box, Button, Card, CardContent, Chip, TextField, Typography } from '@mui/material';
import { useObjectUrl } from '../hooks/useObjectUrl.js';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const normalizeName = (name) => name.trim().toLocaleLowerCase();

export { normalizeName };

const PersonPicker = ({
    position,
    name,
    file,
    selectedImageUrl,
    details,
    people,
    onNameChange,
    onFileChange,
    onImageChange,
    onDetailsChange,
}) => {
    const [dragActive, setDragActive] = useState(false);
    const [dropError, setDropError] = useState('');
    const previewUrl = useObjectUrl(file);
    const normalizedName = normalizeName(name);
    const exactPerson = useMemo(
        () => people.find(person => normalizeName(person.name) === normalizedName),
        [normalizedName, people]
    );
    const photos = exactPerson?.images || [];
    const chosenImageUrl = previewUrl || selectedImageUrl;

    const chooseUpload = (nextFile) => {
        if (nextFile && !ALLOWED_IMAGE_TYPES.has(nextFile.type)) {
            setDropError('Please drop a JPEG, PNG, or WebP image.');
            return;
        }
        setDropError('');
        onFileChange(nextFile);
        if (nextFile) onImageChange('');
    };

    const handleDrop = (event) => {
        event.preventDefault();
        setDragActive(false);
        const droppedFile = event.dataTransfer?.files?.[0];
        if (droppedFile) chooseUpload(droppedFile);
    };

    return (
        <Card variant="outlined" sx={{ height: '100%', borderRadius: 3, boxShadow: 0 }}>
            <CardContent sx={{ height: '100%', p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
                <Typography variant="h6" fontWeight="bold">Person {position}</Typography>
                <Typography variant="body2" color="text.secondary" mb={2}>
                    Start with their name. Existing people and photos will appear automatically.
                </Typography>
                <Autocomplete
                    freeSolo
                    options={people}
                    value={exactPerson || null}
                    inputValue={name}
                    getOptionLabel={(option) => typeof option === 'string' ? option : option.name}
                    isOptionEqualToValue={(option, value) => normalizeName(option.name) === normalizeName(typeof value === 'string' ? value : value.name)}
                    onInputChange={(_, value, reason) => {
                        if (reason === 'input') {
                            onNameChange(value);
                            // Keep an uploaded photo while fixing typos in the name; only drop a
                            // selected existing-person photo if it no longer belongs to the typed person.
                            if (selectedImageUrl) {
                                const matchingPerson = people.find(
                                    (person) => normalizeName(person.name) === normalizeName(value)
                                );
                                if (!matchingPerson?.images?.includes(selectedImageUrl)) {
                                    onImageChange('');
                                }
                            }
                        } else if (reason === 'clear') {
                            onNameChange('');
                            onFileChange(null);
                            onImageChange('');
                        }
                    }}
                    onChange={(_, value) => {
                        const nextName = typeof value === 'string' ? value : value?.name || '';
                        onNameChange(nextName);
                        if (typeof value === 'object' && value?.images?.[0]) {
                            onFileChange(null);
                            onImageChange(value.images[0]);
                        } else if (!value) {
                            onFileChange(null);
                            onImageChange('');
                        }
                    }}
                    renderOption={(props, option) => (
                        <Box component="li" {...props} key={option.name}>
                            {option.images[0] && (
                                <Box component="img" src={option.images[0]} alt="" sx={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 1, mr: 1.5 }} />
                            )}
                            <Box>
                                <Typography variant="body2" fontWeight="medium">{option.name}</Typography>
                                {option.tags?.length > 0 && (
                                    <Typography variant="caption" color="text.secondary">{option.tags.slice(0, 3).join(', ')}</Typography>
                                )}
                            </Box>
                        </Box>
                    )}
                    renderInput={(params) => (
                        <TextField
                            {...params}
                            label={`${position === 1 ? 'First' : 'Second'} Person's Name`}
                            placeholder="Type a name"
                            required
                        />
                    )}
                />

                {exactPerson && (
                    <Alert severity="success" sx={{ mt: 2 }}>
                        Found in the database. Choose an existing photo or upload another one.
                    </Alert>
                )}

                {exactPerson && photos.length > 0 && (
                    <Box sx={{ mt: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">
                            Existing photos
                        </Typography>
                        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, mt: 1 }}>
                            {photos.map((image, index) => (
                                <Box
                                    component="button"
                                    type="button"
                                    key={image}
                                    aria-label={`Use existing photo ${index + 1} of ${name}`}
                                    aria-pressed={!file && selectedImageUrl === image}
                                    onClick={() => {
                                        onFileChange(null);
                                        onImageChange(image);
                                    }}
                                    sx={{
                                        p: 0,
                                        height: 88,
                                        overflow: 'hidden',
                                        borderRadius: 1.5,
                                        border: 3,
                                        borderColor: !file && selectedImageUrl === image ? 'primary.main' : 'transparent',
                                        cursor: 'pointer',
                                        bgcolor: 'grey.100',
                                    }}
                                >
                                    <Box component="img" src={image} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                                </Box>
                            ))}
                        </Box>
                    </Box>
                )}

                <Button variant={chosenImageUrl ? 'outlined' : 'contained'} component="label" fullWidth sx={{ py: 1.25, mt: 2 }}>
                    {file ? 'Replace Uploaded Photo' : exactPerson ? 'Upload a Different Photo' : 'Upload Photo'}
                    <input
                        type="file"
                        hidden
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => chooseUpload(event.target.files?.[0] || null)}
                    />
                </Button>
                <Typography variant="caption" color="text.secondary" display="block" mt={1} noWrap>
                    {file?.name || (chosenImageUrl ? 'Using an existing photo' : 'JPEG, PNG or WebP · or drag & drop below')}
                </Typography>
                {dropError && <Alert severity="warning" sx={{ mt: 1 }}>{dropError}</Alert>}
                <Box
                    onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
                    onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
                    onDragLeave={(event) => { event.preventDefault(); setDragActive(false); }}
                    onDrop={handleDrop}
                    sx={{
                        height: 220,
                        mt: 2,
                        overflow: 'hidden',
                        borderRadius: 2,
                        bgcolor: dragActive ? 'action.hover' : 'grey.50',
                        border: dragActive ? '2px dashed' : '1px solid',
                        borderColor: dragActive ? 'primary.main' : 'divider',
                        display: 'grid',
                        placeItems: 'center',
                        transition: 'border-color 140ms ease, background-color 140ms ease',
                    }}
                >
                    {chosenImageUrl ? (
                        <Box component="img" src={chosenImageUrl} alt={`${name || `Person ${position}`} preview`} sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                        <Typography variant="body2" color="text.secondary">
                            {dragActive ? 'Drop photo here' : 'Choose, upload, or drop a photo'}
                        </Typography>
                    )}
                </Box>

                {name.trim().length > 1 && !exactPerson && (
                    <Box sx={{ mt: 2.5 }}>
                        <Box display="flex" gap={1} alignItems="center" mb={1.5}>
                            <Chip label="New person" size="small" color="secondary" />
                            <Typography variant="body2" color="text.secondary">Add some useful reference details.</Typography>
                        </Box>
                        <TextField
                            label="Known For / Description"
                            value={details.knownFor}
                            onChange={(event) => onDetailsChange({ ...details, knownFor: event.target.value })}
                            fullWidth
                            multiline
                            minRows={2}
                            placeholder="Actor, football player, role, occupation..."
                            sx={{ mb: 2 }}
                        />
                        <TextField
                            label="IMDb or Reference URL"
                            value={details.referenceUrl}
                            onChange={(event) => onDetailsChange({ ...details, referenceUrl: event.target.value })}
                            fullWidth
                            type="url"
                            placeholder="https://www.imdb.com/name/..."
                            sx={{ mb: 2 }}
                        />
                        <TextField
                            label="Person Tags"
                            value={details.tags}
                            onChange={(event) => onDetailsChange({ ...details, tags: event.target.value })}
                            fullWidth
                            placeholder="Actor, Portugal, 1990s"
                            helperText="Separate tags with commas."
                        />
                    </Box>
                )}
            </CardContent>
        </Card>
    );
};

export default PersonPicker;
