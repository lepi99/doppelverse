import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { THEMES } from '../utils/firestoreUtils.js';
import { fetchMatchesPage, fetchUserMatches } from '../utils/matchQueries.js';
import { buildBrowseUrl, parseBrowseParams, TAB_PATHS } from '../utils/routes.js';
import MatchItem from '../components/MatchItem.jsx';
import {
    Alert,
    Box,
    Button,
    Chip,
    CircularProgress,
    Divider,
    FormControl,
    InputLabel,
    MenuItem,
    Paper,
    Select,
    Stack,
    TextField,
    Typography,
} from '@mui/material';

function readInitialFilters() {
    if (typeof window === 'undefined') {
        return { theme: 'all', sort: 'votes', q: '', tag: '', mine: false };
    }
    const parsed = parseBrowseParams(window.location.search);
    return {
        ...parsed,
        theme: parsed.theme === 'all' || THEMES[parsed.theme] ? parsed.theme : 'all',
    };
}

function matchesSearchAndTag(match, searchQuery, selectedTag) {
    if (selectedTag) {
        const needleTag = selectedTag.trim().toLocaleLowerCase();
        const tags = Array.isArray(match.customTags) ? match.customTags : [];
        if (!tags.some((tag) => String(tag).trim().toLocaleLowerCase() === needleTag)) {
            return false;
        }
    }
    const queryText = searchQuery.trim().toLocaleLowerCase();
    if (!queryText) return true;
    const haystack = [
        match.celebrityName,
        match.candidateName,
        match.themeName,
        match.analysis,
        ...(Array.isArray(match.customTags) ? match.customTags : []),
    ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
    return haystack.includes(queryText);
}

// --- Browse Community Doubles Tab Component ---
const BrowseDoublesTab = ({ db, userId, onOpenPair, onTagClick, deletedPairIds }) => {
    const initial = useMemo(() => readInitialFilters(), []);
    const [selectedTheme, setSelectedTheme] = useState(initial.theme);
    const [sortBy, setSortBy] = useState(initial.sort); // 'votes' or 'timestamp'
    const [searchQuery, setSearchQuery] = useState(initial.q);
    const [selectedTag, setSelectedTag] = useState(initial.tag);
    const [onlyMine, setOnlyMine] = useState(initial.mine);
    const [matches, setMatches] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(null);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [hasMore, setHasMore] = useState(false);
    const requestToken = useRef(0);

    // Sync filter state to URL query parameters while on /browse.
    useEffect(() => {
        if (typeof window === 'undefined' || window.location.pathname !== TAB_PATHS.explorer) return;
        const nextUrl = buildBrowseUrl({
            theme: selectedTheme,
            sort: sortBy,
            q: searchQuery,
            tag: selectedTag,
            mine: Boolean(onlyMine && userId),
        });
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (nextUrl !== currentUrl) {
            window.history.replaceState(window.history.state, '', nextUrl);
        }
    }, [selectedTheme, sortBy, searchQuery, selectedTag, onlyMine, userId]);

    // If user signs out while "My Doppels" is active, fall back to community feed.
    useEffect(() => {
        if (!userId && onlyMine) setOnlyMine(false);
    }, [userId, onlyMine]);

    // First page: refetched whenever the server-side filter or sort changes.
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

        const request = onlyMine && userId
            ? fetchUserMatches(db, userId, { sortBy }).then((items) => ({
                matches: selectedTheme === 'all' ? items : items.filter((item) => item.themeId === selectedTheme),
                cursor: null,
                hasMore: false,
            }))
            : fetchMatchesPage(db, { themeId: selectedTheme, sortBy });

        request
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
    }, [db, selectedTheme, sortBy, onlyMine, userId]);

    const loadMore = useCallback(async () => {
        if (loadingMore || !hasMore || onlyMine) return;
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
    }, [cursor, db, hasMore, loadingMore, onlyMine, selectedTheme, sortBy]);

    const handleTagSelect = useCallback((tag) => {
        setSelectedTag(tag);
        onTagClick?.(tag);
    }, [onTagClick]);

    const visibleMatches = useMemo(() => {
        const removed = deletedPairIds instanceof Set ? deletedPairIds : null;
        return matches.filter((match) => (
            (!removed || !removed.has(match.id))
            && matchesSearchAndTag(match, searchQuery, selectedTag)
        ));
    }, [deletedPairIds, matches, searchQuery, selectedTag]);

    const hasActiveClientFilter = Boolean(searchQuery.trim() || selectedTag);

    return (
        <Box>
            <Typography variant="h4" component="h1" fontWeight="bold" color="text.primary" mb={2}>
                Browse Doppels
            </Typography>
            <Typography variant="body1" color="text.secondary" mb={3}>
                Explore all look-alike matches submitted by the community. Vote for your favorites or add your own!
            </Typography>
            <Divider sx={{ mb: 3 }} />

            <Paper variant="outlined" sx={{ p: 2.5, mb: 4, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.82)' }}>
                <Stack spacing={2}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                        <TextField
                            label="Search doppels"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by person, description, or tag…"
                            fullWidth
                        />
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

                    {(userId || selectedTag || searchQuery.trim()) && (
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                            {userId && (
                                <Chip
                                    label="My Doppels"
                                    clickable
                                    color={onlyMine ? 'primary' : 'default'}
                                    variant={onlyMine ? 'filled' : 'outlined'}
                                    aria-pressed={onlyMine}
                                    onClick={() => setOnlyMine((current) => !current)}
                                />
                            )}
                            {selectedTag && (
                                <Chip
                                    label={`Tag: ${selectedTag}`}
                                    color="secondary"
                                    onDelete={() => setSelectedTag('')}
                                />
                            )}
                            {(hasActiveClientFilter || onlyMine || selectedTheme !== 'all') && (
                                <Button
                                    size="small"
                                    onClick={() => {
                                        setSearchQuery('');
                                        setSelectedTag('');
                                        setSelectedTheme('all');
                                        setOnlyMine(false);
                                    }}
                                >
                                    Clear filters
                                </Button>
                            )}
                        </Stack>
                    )}
                </Stack>
            </Paper>

            {loading && <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>}
            {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}
            {!loading && !error && (
                visibleMatches.length === 0 ? (
                    <Box textAlign="center" py={4}>
                        <Typography color="text.secondary" sx={{ fontStyle: 'italic', mb: 1 }}>
                            {onlyMine
                                ? 'You have not published any doppels matching this filter yet.'
                                : hasActiveClientFilter
                                    ? 'No loaded doppels match your search or tag filter.'
                                    : 'No matches found for this filter. Be the first to create one!'}
                        </Typography>
                    </Box>
                ) : (
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 3 }}>
                        {visibleMatches.map(match => (
                            <Box key={match.id} sx={{ minWidth: 0, display: 'flex' }}>
                                <MatchItem match={match} onOpen={onOpenPair} onTagClick={handleTagSelect} />
                            </Box>
                        ))}
                    </Box>
                )
            )}
            {!loading && !error && hasMore && (
                <Box textAlign="center" mt={4}>
                    {loadMoreError && <Alert severity="error" sx={{ mb: 2 }}>{loadMoreError}</Alert>}
                    <Button variant="outlined" onClick={loadMore} disabled={loadingMore}>
                        {loadingMore ? 'Loading…' : hasActiveClientFilter ? 'Load more to search' : 'Load more doppels'}
                    </Button>
                </Box>
            )}
        </Box>
    );
};

export default BrowseDoublesTab;
