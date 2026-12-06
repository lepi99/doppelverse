import React from 'react';
import { Alert } from '@mui/material';

// What happens to a photo differs by flow, so the wording is chosen by mode:
// - analyze: sent to Gemini through a Cloud Function, nothing is saved (local-scoring themes).
// - save: sent to Gemini, then stored and shown publicly with the result (AI themes).
// - publish: stored and shown publicly as part of a suggested pair.
const MESSAGES = {
    analyze: "Your photo is resized in your browser and sent to Google's Gemini (through Doppelverse's server) to describe visible facial features. Doppelverse does not store it, and the result is not saved.",
    aiPreview: "Your photo is sent to Google's Gemini to find a match, but nothing is stored or published unless you click Publish to community.",
    save: "Your photo is sent to Google's Gemini to find a match, then saved with the result as a public post that anyone can view. Only upload photos you are happy to share.",
    publish: "Photos you add here are saved and shown publicly with the pair. Only upload photos you have the right to share, and do not use photos of people who have not agreed.",
};

const PhotoPrivacyNotice = ({ mode, sx }) => {
    const message = MESSAGES[mode];
    if (!message) return null;
    return (
        <Alert severity="info" variant="outlined" icon={false} sx={{ mb: 2, fontSize: '0.8rem', ...sx }} data-testid="photo-privacy-notice">
            {message}
        </Alert>
    );
};

export default PhotoPrivacyNotice;
