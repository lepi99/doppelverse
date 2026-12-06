import React, { useState, useCallback, useEffect } from 'react';
import { handleVote } from '../utils/firestoreUtils.js';
import { isPlainLeftClick, pairPath } from '../utils/routes.js';
import { useFirebase } from '../hooks/useFirebase.js';
import { Card, Typography, Chip, Box, Stack, Button, Divider } from '@mui/material';


/**
 * Component for displaying a single match item.
 * @param {object} match - The match data object.
 * @param {boolean} isHome - If true, renders a simplified view for the home/recent lists.
 */
const MatchItem = ({ match, isHome = false, onOpen, onTagClick, commentCount = 0 }) => {
    const [votes, setVotes] = useState(match.votes);
    const [voted, setVoted] = useState(false);
    const [reaction, setReaction] = useState(null);
    const [voteError, setVoteError] = useState('');
    const { db, userId, userReactions, recordReaction } = useFirebase();
    const storedReaction = userId && match.id ? userReactions?.[match.id] || null : null;

    useEffect(() => {
        setVotes(match.votes);
        if (storedReaction === 'up') {
            setReaction('doppel');
            setVoted(true);
        } else if (storedReaction === 'like') {
            setReaction('like');
            setVoted(true);
        } else if (userId && match.votedBy?.includes(userId)) {
            setReaction('doppel');
            setVoted(true);
        } else {
            setReaction(null);
            setVoted(false);
        }
    }, [match.votes, match.votedBy, storedReaction, userId]);

    // Memoized handler for voting
    const voteHandler = useCallback(async () => {
        if (voted || !db || !userId) return;
        setVoted(true);
        setVoteError('');
        const result = await handleVote(db, userId, match.id);
        if (result.success) {
            setVotes(result.newVotes);
            setVoted(true);
            setReaction('doppel');
            recordReaction?.(match.id, 'up');
        } else {
            setVoted(false); // Re-enable if the vote failed
            setVoteError(`Unable to record your vote (${result.errorCode || 'vote-failed'}). Please try again.`);
        }
    }, [db, userId, match.id, voted, recordReaction]);

    const renderImages = (large = false) => {
        const imgSx = large
            ? { display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 1.5, boxShadow: 1 }
            : { width: { xs: 60, sm: 80 }, height: { xs: 60, sm: 80 }, objectFit: 'cover', borderRadius: 1.5, boxShadow: 1 };
        const userImage = match.userImageThumbUrl || match.userImageUrl || (match.userImageBase64 ? `data:image/jpeg;base64,${match.userImageBase64}` : null);
        const famousImage = match.famousImageThumbUrl || match.famousImageUrl || (match.famousImageBase64 ? `data:image/jpeg;base64,${match.famousImageBase64}` : null);
        if (match.matchType === 'user_suggested' && famousImage) {
            return (
                <Stack direction="row" spacing={1} sx={large ? { width: '100%' } : undefined}>
                    <Box position="relative" sx={large ? { flex: 1, minWidth: 0 } : undefined}>
                        <Box component="img" loading="lazy" decoding="async" src={famousImage} alt={match.celebrityName} onError={(e) => e.target.src = `https://placehold.co/80x80/6366F1/FFFFFF?text=${encodeURIComponent(match.celebrityName?.slice(0, 10) || 'Photo')}`} sx={imgSx} />
                        <Chip label={match.celebrityName} title={match.celebrityName} size="small" sx={{ position: 'absolute', top: -8, left: -8, maxWidth: 112, bgcolor: 'primary.main', color: 'white', height: 18, fontSize: '0.65rem', '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis' } }} />
                    </Box>
                    <Box position="relative" sx={large ? { flex: 1, minWidth: 0 } : undefined}>
                        <Box component="img" loading="lazy" decoding="async" src={userImage || undefined} alt={match.candidateName || 'Second match'} onError={(e) => e.target.src = `https://placehold.co/80x80/EC4899/FFFFFF?text=${encodeURIComponent(match.candidateName?.slice(0, 10) || 'Photo')}`} sx={imgSx} />
                        <Chip label={match.candidateName || 'Second match'} title={match.candidateName || 'Second match'} size="small" sx={{ position: 'absolute', top: -8, left: -8, maxWidth: 112, bgcolor: 'secondary.main', color: 'white', height: 18, fontSize: '0.65rem', '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis' } }} />
                    </Box>
                </Stack>
            );
        }
        return (
            <Box component="img" loading="lazy" decoding="async" src={userImage || undefined} alt="User Match" onError={(e) => e.target.src = 'https://placehold.co/80x80/EEEEEE/AAAAAA?text=Image'} sx={imgSx} />
        );
    };

    const renderTags = () => {
        if (match.customTags && match.customTags.length > 0) {
            return (
                <Stack direction="row" spacing={0.5} mt={1} useFlexGap flexWrap="wrap">
                    {match.customTags.map(tag => (
                        <Chip
                            key={tag}
                            label={tag}
                            size="small"
                            clickable={Boolean(onTagClick)}
                            onClick={onTagClick ? (event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                onTagClick(tag);
                            } : undefined}
                            sx={{ bgcolor: 'grey.200', color: 'text.secondary', fontSize: '0.7rem' }}
                        />
                    ))}
                </Stack>
            );
        }
        return null;
    };

    const title = match.matchType === 'user_suggested'
        ? `${match.celebrityName} vs. ${match.candidateName || 'Candidate'}`
        : match.celebrityName;
    const description = match.analysis ? (match.analysis.length > 100 ? match.analysis.substring(0, 100) + '...' : match.analysis) : 'No description provided.';

    // Cards are real links so they can be opened in a new tab, copied, and crawled;
    // a plain click keeps the in-app dialog.
    const pairHref = onOpen && match.id ? pairPath(match.id) : undefined;
    const openPair = (event) => {
        if (!onOpen || !isPlainLeftClick(event)) return;
        event.preventDefault();
        onOpen(match);
    };

    if (isHome) {
        // Simplified view for Home/Leaderboard
        return (
            <Stack
                component={pairHref ? 'a' : 'div'}
                href={pairHref}
                onClick={pairHref ? openPair : undefined}
                direction="row"
                alignItems="center"
                useFlexGap
                flexWrap="wrap"
                spacing={0}
                columnGap={2}
                rowGap={1}
                flexGrow={1}
                minWidth={0}
                textAlign="left"
                sx={pairHref ? { p: 0, color: 'inherit', textDecoration: 'none', cursor: 'pointer', font: 'inherit', '&:hover h6': { textDecoration: 'underline' } } : undefined}
            >
                {renderImages()}
                <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
                    <Typography variant="subtitle1" fontWeight="bold" sx={{ lineHeight: 1.3, overflowWrap: 'anywhere' }}>{title}</Typography>
                    <Typography variant="caption" color="primary" fontStyle="italic" display="block">{match.themeName}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ whiteSpace: 'nowrap' }}>
                        ✨ {votes} {votes === 1 ? 'vote' : 'votes'} · 💬 {commentCount} {commentCount === 1 ? 'comment' : 'comments'}
                    </Typography>
                    {reaction && (
                        <Typography variant="caption" color="secondary.main" fontWeight="bold" display="block">
                            Your reaction: {reaction === 'doppel' ? '✨ Doppel' : '👍 Like'}
                        </Typography>
                    )}
                    {renderTags()}
                </Box>
            </Stack>
        );
    }

    // Detailed view for Browse/Explorer tab
    return (
        <Card variant="outlined" sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0, p: 2, gap: 2 }}>
            <Box sx={{ pt: 1, pl: 1 }}>
                {renderImages(true)}
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 }}>
                <Typography variant="h6" fontWeight="bold" color="primary.dark" sx={{ lineHeight: 1.3, overflowWrap: 'anywhere' }}>{title}</Typography>
                <Typography variant="body2" color="text.secondary" fontStyle="italic" sx={{ mt: 0.5, mb: 1 }}>{description}</Typography>
                {renderTags()}
                <Box flexGrow={1} />
                <Divider sx={{ my: 1.5 }} />
                <Typography variant="caption" color="text.secondary" display="block" mb={1}>Category: <Box component="span" fontWeight="bold">{match.themeName}</Box></Typography>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                        {onOpen && <Button component="a" href={pairHref} onClick={openPair} variant="outlined" size="small">View & comment</Button>}
                        <Button
                            onClick={voteHandler}
                            disabled={voted || !userId}
                            variant="contained"
                            color="success"
                            size="small"
                            sx={{
                                borderRadius: 5,
                                px: 1.5,
                                ...(voted && {
                                    '&.Mui-disabled': {
                                        color: 'success.contrastText',
                                        bgcolor: 'success.main',
                                        opacity: 1,
                                    },
                                }),
                            }}
                        >
                            {!userId
                                ? 'Sign in to vote'
                                : voted
                                    ? `${reaction === 'doppel' ? '✨' : '👍'} Your ${reaction === 'doppel' ? 'Doppel' : 'Like'} (${votes})`
                                    : `✨ Doppel (${votes})`}
                        </Button>
                </Stack>
                {voteError && <Typography variant="caption" color="error" display="block" mt={1}>{voteError}</Typography>}
            </Box>
        </Card>
    );
};

export default MatchItem;
