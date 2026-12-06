import React, { useState, useEffect, useCallback } from 'react';
import { fetchCharactersPage } from '../utils/matchQueries.js';
import { Box, Card, CardMedia, CardContent, Typography, CircularProgress, Alert, Link, Button } from '@mui/material';

const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || '').trim());

const VisualizeTab = ({ db, userId }) => {
    const [characters, setCharacters] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        // Wait for both the db connection and the user to be authenticated
        if (!db || !userId) {
            // Wait for the db connection to be established
            // If there's no user, we can't fetch data due to security rules.
            // We'll show a message instead of being stuck on loading.
            if (!userId) {
                setLoading(false);
            }
            return undefined;
        }

        let cancelled = false;
        // One-off paginated read: a live listener would re-read every character on each change.
        fetchCharactersPage(db)
            .then((page) => {
                if (cancelled) return;
                setCharacters(page.characters);
                setCursor(page.cursor);
                setHasMore(page.hasMore);
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Error fetching characters:", err);
                setError("Failed to fetch characters from the database.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => { cancelled = true; };
    }, [db, userId]);

    const loadMore = useCallback(async () => {
        if (loadingMore || !hasMore) return;
        setLoadingMore(true);
        setLoadMoreError(null);
        try {
            const page = await fetchCharactersPage(db, { cursor });
            setCharacters(current => {
                const seen = new Set(current.map(char => char.id));
                return [...current, ...page.characters.filter(char => !seen.has(char.id))];
            });
            setCursor(page.cursor);
            setHasMore(page.hasMore);
        } catch (err) {
            console.error("Error loading more characters:", err);
            setLoadMoreError("Could not load more characters. Please try again.");
        } finally {
            setLoadingMore(false);
        }
    }, [cursor, db, hasMore, loadingMore]);

    if (loading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" py={6}>
                <CircularProgress />
                <Typography sx={{ ml: 2 }}>Loading characters...</Typography>
            </Box>
        );
    }

    if (error) {
        return <Alert severity="error">{error}</Alert>;
    }

    if (!userId) {
        return (
            <Alert severity="warning">Please log in to view the database content.</Alert>
        );
    }

    return (
        <Box>
            <Typography variant="h4" component="h1" fontWeight="bold" color="text.primary" mb={2}>
                Visualize Database
            </Typography>
            <Typography variant="body1" color="text.secondary" mb={3}>
                Here are the characters currently in the database, loaded in pages.
            </Typography>
            {characters.length === 0 ? (
                <Alert severity="info">No characters found. Use the &quot;Upload&quot; tab to add some!</Alert>
            ) : (
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: {
                            xs: '1fr',
                            sm: 'repeat(2, minmax(0, 1fr))',
                            md: 'repeat(3, minmax(0, 1fr))',
                            lg: 'repeat(4, minmax(0, 1fr))',
                        },
                        gap: 3,
                    }}
                >
                    {characters.map((char) => (
                        <Card key={char.id} variant="outlined" sx={{ height: '100%', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                            <CardMedia
                                component="img"
                                height="200"
                                image={char.photoThumb || char.photo}
                                alt={char.name}
                                loading="lazy"
                                decoding="async"
                                sx={{ objectFit: 'cover' }}
                            />
                            <CardContent sx={{ flexGrow: 1 }}>
                                <Typography gutterBottom variant="h6" component="div" noWrap title={char.name}>{char.name}</Typography>
                                <Typography variant="body2" color="text.secondary">Type: {char.type}</Typography>
                                {char.photo_credit && (
                                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
                                        Credit:{' '}
                                        {isHttpUrl(char.photo_credit) ? (
                                            <Link href={char.photo_credit} target="_blank" rel="noopener noreferrer">{char.photo_credit}</Link>
                                        ) : (
                                            char.photo_credit
                                        )}
                                    </Typography>
                                )}
                            </CardContent>
                        </Card>
                    ))}
                </Box>
            )}
            {hasMore && (
                <Box textAlign="center" mt={4}>
                    {loadMoreError && <Alert severity="error" sx={{ mb: 2 }}>{loadMoreError}</Alert>}
                    <Button variant="outlined" onClick={loadMore} disabled={loadingMore}>
                        {loadingMore ? 'Loading…' : 'Load more characters'}
                    </Button>
                </Box>
            )}
        </Box>
    );
};

export default VisualizeTab;