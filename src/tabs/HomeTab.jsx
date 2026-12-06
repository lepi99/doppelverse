import React, { useState, useEffect } from 'react';
import { onSnapshot, query, limit, orderBy } from 'firebase/firestore';
import { getCollectionRef } from '../utils/firestoreUtils.js';
import { fetchCommentCounts } from '../utils/matchQueries.js';
import { withoutHiddenMatches } from '../utils/moderation.js';
import MatchItem from '../components/MatchItem.jsx';
import { Box, Card, CardContent, Typography, Alert, Chip, Stack } from '@mui/material';

export const TOP_LIMIT = 10;
export const RECENT_LIMIT = 5;
// Over-fetch before filtering moderated pairs so hidden items do not shrink the visible lists.
export const TOP_FETCH_LIMIT = 25;
export const RECENT_FETCH_LIMIT = 15;

const ordinalRank = (rank) => {
    const remainder = rank % 100;
    if (remainder >= 11 && remainder <= 13) return `${rank}th`;
    if (rank % 10 === 1) return `${rank}st`;
    if (rank % 10 === 2) return `${rank}nd`;
    if (rank % 10 === 3) return `${rank}rd`;
    return `${rank}th`;
};

// --- Home & Leaderboard Tab Component ---
const HomeTab = ({ db, onOpenPair, onTagClick, pairOpen = false }) => {
    const [topDoubles, setTopDoubles] = useState([]);
    const [recentDoubles, setRecentDoubles] = useState([]);
    const [topLoaded, setTopLoaded] = useState(false);
    const [recentLoaded, setRecentLoaded] = useState(false);
    const [error, setError] = useState(null);
    const [commentCounts, setCommentCounts] = useState({});

    useEffect(() => {
        if (!db) return;

        setTopLoaded(false);
        setRecentLoaded(false);

        const topDoublesQuery = query(getCollectionRef(db), orderBy("votes", "desc"), limit(TOP_FETCH_LIMIT));
        const unsubscribeTop = onSnapshot(topDoublesQuery, (snapshot) => {
            const matches = [];
            snapshot.forEach((doc) => matches.push(doc.data()));
            setTopDoubles(withoutHiddenMatches(matches).slice(0, TOP_LIMIT));
            setTopLoaded(true);
            setError(null);
        }, (err) => {
            console.error("Top Doubles Listener Error:", err);
            setTopLoaded(true);
            setError("Error: Insufficient permissions for Leaderboard read. (Check Firestore Rules)");
        });

        // Recent Doubles Listener
        const recentDoublesQuery = query(getCollectionRef(db), orderBy("timestamp", "desc"), limit(RECENT_FETCH_LIMIT));
        const unsubscribeRecent = onSnapshot(recentDoublesQuery, (snapshot) => {
            const matches = [];
            snapshot.forEach((doc) => matches.push(doc.data()));
            setRecentDoubles(withoutHiddenMatches(matches).slice(0, RECENT_LIMIT));
            setRecentLoaded(true);
        }, (err) => {
            console.error("Recent Doubles Listener Error:", err);
            setRecentLoaded(true);
            // Don't overwrite the main error
        });
        return () => {
            unsubscribeTop();
            unsubscribeRecent();
        };
    }, [db]);

    // Count comments only for the pairs on screen, not the whole collection.
    const visiblePairIds = [...new Set([...topDoubles, ...recentDoubles].map(match => match.id))].sort().join(',');
    useEffect(() => {
        if (!db || !visiblePairIds || pairOpen) return undefined;
        let cancelled = false;
        fetchCommentCounts(db, visiblePairIds.split(','))
            .then(counts => {
                if (!cancelled) setCommentCounts(counts);
            })
            .catch(err => console.error('Comment count error:', err));
        return () => { cancelled = true; };
    }, [db, visiblePairIds, pairOpen]);

    const renderLeaderboardList = (matches, title) => {
        if (error) return <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>;
        if (!topLoaded) return <Typography color="text.secondary" align="center" sx={{ my: 2, fontStyle: 'italic' }}>Loading top matches...</Typography>;
        if (!matches.length) return <Typography color="text.secondary" align="center" sx={{ my: 2, fontStyle: 'italic' }}>No {title} yet!</Typography>;

        return (
            <Stack spacing={2}>
                {matches.map((match, index) => {
                    const rank = index === 0 || Number(matches[index - 1].votes || 0) !== Number(match.votes || 0)
                        ? index + 1
                        : 1 + matches.findIndex(item => Number(item.votes || 0) === Number(match.votes || 0));
                    const rankLabel = ordinalRank(rank);
                    const rankColors = {
                        0: { color: 'warning', borderColor: 'warning.main' }, // 1st place
                        1: { color: 'default', borderColor: 'grey.500' },     // 2nd place
                        2: { color: 'secondary', borderColor: 'secondary.dark' } // 3rd place
                    };
                    const rankStyle = rankColors[rank - 1] || { color: 'default', borderColor: 'grey.300' };

                    return (
                        <Card key={match.id} variant="outlined" sx={{ position: 'relative', display: 'flex', alignItems: 'center', p: 1.5, boxShadow: 1, borderLeft: 4, borderColor: rankStyle.borderColor }}>
                            <Chip
                                label={rankLabel}
                                color={rankStyle.color}
                                size="small"
                                aria-label={`Rank ${ordinalRank(rank)}`}
                                title={`Ranked ${ordinalRank(rank)} by votes`}
                                sx={{
                                    position: 'absolute',
                                    top: 8,
                                    right: 8,
                                    zIndex: 1,
                                    fontWeight: 'bold',
                                    fontSize: '0.75rem',
                                    height: 22,
                                    '& .MuiChip-label': {
                                        maxWidth: 'none',
                                        overflow: 'visible',
                                        textOverflow: 'clip',
                                        whiteSpace: 'nowrap'
                                    }
                                }}
                            />
                            <MatchItem match={match} isHome onOpen={onOpenPair} onTagClick={onTagClick} commentCount={commentCounts[match.id] || 0} />
                        </Card>
                    );
                })}
            </Stack>
        );
    };

    return (
        <Box id="tab-home" width="100%">
            {/* Hero Section */}
            <Card sx={{ borderRadius: 4, background: 'linear-gradient(90deg, #e0e7ff 0%, #f3e8ff 50%, #fdf2f8 100%)', boxShadow: 3, mb: 4 }}>
                <CardContent sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <Box>
                        <Typography variant="h3" component="h1" fontWeight="bold" color="text.primary" mb={1} sx={{ fontSize: { xs: '2rem', sm: '2.5rem', md: '3rem' } }}>
                            🌟 Doppels Leaderboard
                        </Typography>
                        <Typography variant="h6" component="p" color="text.secondary" maxWidth={500} sx={{ fontSize: { xs: '1rem', md: '1.25rem' } }}>
                            Discover the top look-alikes, see the latest community matches, and join the fun by voting or adding your own!
                        </Typography>
                    </Box>
                    <Stack direction={{ xs: 'row', sm: 'row' }} spacing={2} alignItems="center" flexShrink={0}>
                        <Chip label={<><span role="img" aria-label="fire">🔥</span> Top {topDoubles.length}</>} color="primary" sx={{ fontWeight: 'bold', fontSize: '1rem', px: 2, py: 2.5 }} />
                        <Chip label={<><span role="img" aria-label="new">🆕</span> {recentDoubles.length} New</>} color="secondary" sx={{ fontWeight: 'bold', fontSize: '1rem', px: 2, py: 2.5 }} />
                    </Stack>
                </CardContent>
            </Card>

            {/* Dashboard Cards */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
                    gap: 3,
                }}
            >
                {/* Leaderboard Card */}
                    <Card sx={{ borderRadius: 3, boxShadow: 2, height: '100%', display: 'flex', flexDirection: 'column', borderTop: 4, borderColor: 'primary.main' }}>
                        <CardContent>
                            <Typography variant="h5" fontWeight="bold" color="primary" mb={1}>
                                🥇 Top 10 Voted Doppels
                            </Typography>
                            <Typography variant="body2" color="text.secondary" mb={2}>
                                Ranked by community votes across all themes.
                            </Typography>
                            {renderLeaderboardList(topDoubles, 'doppels voted on')}
                        </CardContent>
                    </Card>

                {/* Recent Doubles Card */}
                    <Card sx={{ borderRadius: 3, boxShadow: 2, height: '100%', display: 'flex', flexDirection: 'column', borderTop: 4, borderColor: 'secondary.main' }}>
                        <CardContent>
                            <Typography variant="h5" fontWeight="bold" color="secondary" mb={1}>
                                ✨ Recently Added Doppels
                            </Typography>
                            <Typography variant="body2" color="text.secondary" mb={2}>
                                See the newest matches uploaded by the community.
                            </Typography>
                            {error 
                                ? <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>
                                : <Stack spacing={2}>
                                    {!recentLoaded
                                        ? <Typography color="text.secondary" align="center" sx={{ fontStyle: 'italic', py: 2 }}>Loading recent matches...</Typography>
                                        : recentDoubles.length === 0
                                            ? <Typography color="text.secondary" align="center" sx={{ fontStyle: 'italic', py: 2 }}>No recently added doppels yet!</Typography>
                                            : recentDoubles.map(match => (
                                                <Card key={match.id} variant="outlined" sx={{ display: 'flex', p: 1.5, boxShadow: 1, borderLeft: 4, borderColor: 'secondary.light' }}>
                                                    <MatchItem match={match} isHome onOpen={onOpenPair} onTagClick={onTagClick} commentCount={commentCounts[match.id] || 0} />
                                                </Card>
                                            ))}
                                </Stack>}
                        </CardContent>
                    </Card>
            </Box>

        </Box>
    );
};

export default HomeTab;
