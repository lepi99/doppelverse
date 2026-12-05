import React from 'react';
import { Typography, Box, Button } from '@mui/material';

// Result of an AI-themed match: the saved photo, the match, and the vote button.
const AiMatchResult = ({ result, votes, canVote, onVote }) => (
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
                </Box>
            </Box>
        </Box>
    </Box>
);

export default AiMatchResult;
