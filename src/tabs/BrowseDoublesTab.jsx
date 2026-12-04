
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { THEMES } from '../utils/firestoreUtils.js';
import { fetchMatchesPage } from '../utils/matchQueries.js';
import MatchItem from '../components/MatchItem.jsx';
import { Typography, Box, Divider, FormControl, InputLabel, Select, MenuItem, Alert, CircularProgress, Stack, Button, Paper } from '@mui/material';

// --- Browse Community Doubles Tab Component ---
const BrowseDoublesTab = ({ db, onOpenPair }) => {
    const [selectedTheme, setSelectedTheme] = useState('all');
    const [sortBy, setSortBy] = useState('votes'); // 'votes' or 'timestamp'
    const [matches, setMatches] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(null);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [hasMore, setHasMore] = useState(false);
    const requestToken = useRef(0);

    // First page: refetched whenever the filter or sort changes.
    useEffect(() => {
        if (!db) return undefined;
        let cancelled = false;

        setLoading(true);
        setError(null);
        setLoadMoreError(null);
        setMatches([]);
        setCursor(null);
        setHasMore(false);
        requestToken.current += 1;

        fetchMatchesPage(db, { themeId: selectedTheme, sortBy })
            .then((page) => {
                if (cancelled) return;
                setMatches(page.matches);
                setCursor(page.cursor);
                setHasMore(page.hasMore);
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Browse/Explorer Query Error:", err);
                setError("Error reading matches. You may need to create a composite index in Firestore. Check the console for a link.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => { cancelled = true; };
    }, [db, selectedTheme, sortBy]);

    const loadMore = useCallback(async () => {
        if (loadingMore || !hasMore) return;
        setLoadingMore(true);
        setLoadMoreError(null);
        const token = requestToken.current;
        try {
            const page = await fetchMatchesPage(db, { themeId: selectedTheme, sortBy, cursor });
            if (token !== requestToken.current) return; // filter changed while loading
            setMatches(current => {
                const seen = new Set(current.map(match => match.id));
                return [...current, ...page.matches.filter(match => !seen.has(match.id))];
            });
            setCursor(page.cursor);
            setHasMore(page.hasMore);
        } catch (err) {
            console.error("Browse/Explorer Load More Error:", err);
            setLoadMoreError("Could not load more matches. Please try again.");
        } finally {
            setLoadingMore(false);
        }
    }, [cursor, db, hasMore, loadingMore, selectedTheme, sortBy]);

    return (
        <Box>
            <Typography variant="h4" fontWeight="bold" color="text.primary" mb={2}>
                Browse Doppels
            </Typography>
            <Typography variant="body1" color="text.secondary" mb={3}>
                Explore all look-alike matches submitted by the community. Vote for your favorites or add your own!
            </Typography>
            <Divider sx={{ mb: 3 }} />

            <Paper variant="outlined" sx={{ p: 2.5, mb: 4, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.82)' }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormControl fullWidth>
                    <InputLabel id="explorer-theme-filter-label">Filter by Theme</InputLabel>
                    <Select
                        labelId="explorer-theme-filter-label"
                        value={selectedTheme}
                        label="Filter by Theme"
                        onChange={(e) => setSelectedTheme(e.target.value)}
                    >
                        <MenuItem value="all">Show All Themes</MenuItem>
                        {Object.entries(THEMES).map(([id, theme]) => (
                            <MenuItem key={id} value={id}>{theme.name}</MenuItem>
                        ))}
                    </Select>
                </FormControl>
                <FormControl fullWidth>
                    <InputLabel id="explorer-sort-by-label">Sort By</InputLabel>
                    <Select labelId="explorer-sort-by-label" value={sortBy} label="Sort By" onChange={(e) => setSortBy(e.target.value)}>
                        <MenuItem value="votes">Most Voted</MenuItem>
                        <MenuItem value="timestamp">Most Recent</MenuItem>
                    </Select>
                </FormControl>
            </Stack>
            </Paper>

            {loading && <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>}
            {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}
            {!loading && !error && (
                matches.length === 0 ? (
                    <Typography color="text.secondary" align="center" sx={{ fontStyle: 'italic', py: 4 }}>No matches found for this filter. Be the first to create one!</Typography>
                ) : (
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 3 }}>
                        {matches.map(match => (
                            <Box key={match.id} sx={{ minWidth: 0, display: 'flex' }}><MatchItem match={match} onOpen={onOpenPair} /></Box>
                        ))}
                    </Box>
                )
            )}
            {!loading && !error && hasMore && (
                <Box textAlign="center" mt={4}>
                    {loadMoreError && <Alert severity="error" sx={{ mb: 2 }}>{loadMoreError}</Alert>}
                    <Button variant="outlined" onClick={loadMore} disabled={loadingMore}>
                        {loadingMore ? 'Loading…' : 'Load more doppels'}
                    </Button>
                </Box>
            )}
        </Box>
    );
};

export default BrowseDoublesTab;
