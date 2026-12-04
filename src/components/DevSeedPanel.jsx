import React, { useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { storage } from '../firebaseConfig.js';
import { seedCelebrityPairs } from '../utils/celebritySeed.js';

/**
 * Development-only helper (rendered only by `next dev`): publishes the celebrity pairs from
 * scripts/celebrity-pairs.json as the signed-in user, so no extra credentials are needed.
 */
const DevSeedPanel = ({ db, user }) => {
    const [running, setRunning] = useState(false);
    const [log, setLog] = useState([]);
    const [error, setError] = useState(null);

    const run = async () => {
        setRunning(true);
        setError(null);
        setLog([]);
        try {
            const [{ default: data }, { default: credits }] = await Promise.all([
                import('../../scripts/celebrity-pairs.json'),
                import('../../scripts/celebrity-photo-credits.json'),
            ]);
            const { created, skipped } = await seedCelebrityPairs({
                db,
                storage,
                userId: user.uid,
                themeId: data.themeId,
                pairs: data.pairs,
                credits,
                onProgress: (line) => setLog((lines) => [...lines, line]),
            });
            setLog((lines) => [...lines, `Done: ${created} new pair(s), ${skipped} skipped. Open Browse to see them.`]);
        } catch (err) {
            console.error('Seeding failed:', err);
            setError(err.message);
        } finally {
            setRunning(false);
        }
    };

    return (
        <Box sx={{ mt: 3, p: 2, border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
            <Typography variant="subtitle2" fontWeight="bold">Developer tools (only visible in dev)</Typography>
            <Typography variant="body2" color="text.secondary" mb={1.5}>
                {user
                    ? `Publishes the 10 celebrity look-alike pairs as ${user.displayName || user.email}. Existing pairs are skipped.`
                    : 'Sign in (top right) to publish the 10 celebrity look-alike pairs.'}
            </Typography>
            <Button variant="outlined" size="small" onClick={run} disabled={running || !user}>
                {running ? 'Publishing...' : 'Publish celebrity pairs'}
            </Button>
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
            {log.length > 0 && (
                <Stack component="ul" spacing={0.25} sx={{ m: 0, mt: 2, pl: 2 }}>
                    {log.map((line) => <Typography key={line} component="li" variant="caption">{line}</Typography>)}
                </Stack>
            )}
        </Box>
    );
};

export default DevSeedPanel;
