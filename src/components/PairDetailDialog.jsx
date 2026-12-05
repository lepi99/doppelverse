import React, { useCallback, useEffect, useState } from 'react';
import {
    collection,
    doc,
    getDoc,
    limit,
    onSnapshot,
    query,
    serverTimestamp,
    setDoc,
    where,
} from 'firebase/firestore';
import {
    Alert,
    Box,
    Button,
    Chip,
    Dialog,
    DialogContent,
    DialogTitle,
    Divider,
    IconButton,
    Stack,
    TextField,
    Typography,
} from '@mui/material';
import { getNormalizedCollectionRef, handleVote } from '../utils/firestoreUtils.js';
import { COLLECTIONS, newAuditFields } from '../utils/firestoreSchema.js';
import { isHiddenByModeration } from '../utils/moderation.js';
import { pairPath } from '../utils/routes.js';
import ReportDialog from './ReportDialog.jsx';

const VOTE_OPTIONS = [
    { type: 'like', label: 'Like', icon: '👍', reactionType: 'like' },
    { type: 'doppel', label: 'Doppel', icon: '✨', reactionType: 'up' },
];

const PairDetailDialog = ({ match, open, onClose, db, userId }) => {
    const [comments, setComments] = useState([]);
    const [comment, setComment] = useState('');
    const [voteError, setVoteError] = useState('');
    const [commentError, setCommentError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [votes, setVotes] = useState(match?.votes || 0);
    const [votedType, setVotedType] = useState(null);
    const [shareStatus, setShareStatus] = useState('');
    const [reportTarget, setReportTarget] = useState(null);

    useEffect(() => {
        if (!open || !db || !match?.id) return undefined;

        const commentsQuery = query(
            getNormalizedCollectionRef(db, COLLECTIONS.comments),
            where('targetId', '==', match.id),
            limit(100)
        );
        return onSnapshot(commentsQuery, snapshot => {
            const nextComments = snapshot.docs
                .map(item => ({ id: item.id, ...item.data() }))
                .filter(item => item.targetType === 'pair')
                .sort((first, second) => {
                    const firstTime = first.createdAt?.toMillis?.() || 0;
                    const secondTime = second.createdAt?.toMillis?.() || 0;
                    return firstTime - secondTime;
                });
            setComments(nextComments);
            setCommentError('');
        }, error => {
            console.error('Unable to load pair comments:', error);
            setCommentError('Comments could not be loaded right now.');
        });
    }, [db, match?.id, open]);

    useEffect(() => {
        setVotes(match?.votes || 0);
        setVoteError('');
        setCommentError('');
        setVotedType(null);
        if (!open || !db || !userId || !match?.id) return;

        const voteTypes = ['up', 'like'];
        Promise.all(voteTypes.flatMap(type => [
            getDoc(doc(collection(db, COLLECTIONS.votes), `pair_${match.id}_${userId}_${type}`)),
            getDoc(doc(collection(db, COLLECTIONS.votes), `legacyMatch_${match.id}_${userId}_${type}`)),
        ])).then(snapshots => {
            const nextTypes = new Set();
            snapshots.forEach((snapshot, index) => {
                if (snapshot.exists()) nextTypes.add(voteTypes[Math.floor(index / 2)]);
            });
            setVotedType(nextTypes.has('up') ? 'up' : nextTypes.has('like') ? 'like' : null);
        }).catch(error => {
            console.error('Unable to load vote state:', error);
        });
    }, [db, match, open, userId]);

    const castVote = useCallback(async (type) => {
        if (!userId || !match?.id) return;
        setVoteError('');
        const voteType = type === 'doppel' ? 'up' : 'like';
        const result = await handleVote(db, userId, match.id, voteType);
        if (!result.success) {
            setVoteError(`Your vote could not be recorded (${result.errorCode || 'vote-failed'}). Please try again.`);
        } else {
            setVotedType(voteType);
            setVotes(result.newVotes);
        }
    }, [db, match?.id, userId]);

    const submitComment = async (event) => {
        event.preventDefault();
        const body = comment.trim();
        if (!userId || !body || !match?.id) return;

        setSubmitting(true);
        setCommentError('');
        try {
            const commentRef = doc(collection(db, COLLECTIONS.comments));
            await setDoc(
                commentRef,
                {
                    id: commentRef.id,
                    targetType: 'pair',
                    targetId: match.id,
                    parentCommentId: null,
                    body,
                    status: 'visible',
                    ...newAuditFields(userId, serverTimestamp()),
                }
            );
            setComment('');
        } catch (error) {
            console.error('Unable to save comment:', error);
            setCommentError('Your comment could not be posted. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    if (!match) return null;

    const firstImage = match.famousImageUrl || '';
    const secondImage = match.userImageUrl || '';
    const title = match.matchType === 'user_suggested'
        ? `${match.celebrityName} vs. ${match.candidateName || 'Candidate'}`
        : match.celebrityName;

    const sharePair = async () => {
        const url = `${window.location.origin}${pairPath(match.id)}`;
        try {
            if (navigator.share) {
                await navigator.share({ title, url });
                return;
            }
            await navigator.clipboard.writeText(url);
            setShareStatus('Link copied ✓');
        } catch (error) {
            if (error?.name === 'AbortError') return;
            setShareStatus('Copy failed');
        }
        setTimeout(() => setShareStatus(''), 2500);
    };

    return (
        <>
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" scroll="paper">
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                <Box>
                    <Typography variant="h5" fontWeight="bold">{title}</Typography>
                    <Typography variant="body2" color="text.secondary">{match.themeName}</Typography>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center">
                    <Button size="small" variant="outlined" onClick={sharePair}>{shareStatus || 'Share'}</Button>
                    <Button
                        size="small"
                        variant="outlined"
                        color="inherit"
                        disabled={!userId}
                        title={userId ? undefined : 'Sign in to report'}
                        onClick={() => setReportTarget({ targetType: 'pair', targetId: match.id, pairId: match.id, label: title })}
                    >
                        Report
                    </Button>
                    <IconButton aria-label="Close pair details" onClick={onClose}>×</IconButton>
                </Stack>
            </DialogTitle>
            <DialogContent dividers>
                {isHiddenByModeration(match) && (
                    <Alert severity="warning" sx={{ mb: 2 }}>This doppel was removed by moderators and is only visible to admins.</Alert>
                )}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
                    <Box>
                        <Box component="img" src={firstImage} alt={match.celebrityName} sx={{ width: '100%', height: 320, objectFit: 'cover', borderRadius: 2, bgcolor: 'grey.100' }} />
                        <Typography align="center" fontWeight="bold" mt={1}>{match.celebrityName}</Typography>
                    </Box>
                    <Box>
                        <Box component="img" src={secondImage} alt={match.candidateName || 'Doppel'} sx={{ width: '100%', height: 320, objectFit: 'cover', borderRadius: 2, bgcolor: 'grey.100' }} />
                        <Typography align="center" fontWeight="bold" mt={1}>{match.candidateName || 'Doppel'}</Typography>
                    </Box>
                </Box>
                <Typography color="text.secondary" sx={{ lineHeight: 1.7, mt: 3 }}>{match.analysis || 'No description provided.'}</Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mt={2}>
                    {match.customTags?.map(tag => <Chip key={tag} label={tag} size="small" />)}
                </Stack>
                <Divider sx={{ my: 3 }} />
                <Typography variant="h6" fontWeight="bold" mb={1.5}>How would you rate this match?</Typography>
                {votedType && (
                    <Chip
                        color={votedType === 'up' ? 'secondary' : 'primary'}
                        label={`Your reaction: ${votedType === 'up' ? '✨ Doppel' : '👍 Like'}`}
                        sx={{ mb: 1.5, fontWeight: 'bold' }}
                    />
                )}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} mb={1}>
                    {VOTE_OPTIONS.map(option => {
                        const isSelected = votedType === option.reactionType;
                        const color = option.type === 'doppel' ? 'secondary' : 'primary';
                        return (
                            <Button
                                key={option.type}
                                variant={isSelected ? 'contained' : 'outlined'}
                                color={color}
                                disabled={!userId || isSelected}
                                aria-pressed={isSelected}
                                onClick={() => castVote(option.type)}
                                sx={{
                                    minWidth: 130,
                                    borderWidth: 2,
                                    fontWeight: isSelected ? 800 : 600,
                                    opacity: 1,
                                    '&:hover': { borderWidth: 2 },
                                    ...(isSelected && {
                                        boxShadow: 3,
                                        '&.Mui-disabled': {
                                            color: `${color}.contrastText`,
                                            bgcolor: `${color}.main`,
                                            opacity: 0.55,
                                            borderColor: `${color}.main`,
                                            borderWidth: 2,
                                        },
                                    }),
                                }}
                            >
                                {option.icon} {option.label}
                                {isSelected ? ' — Your vote ✓' : ''}
                            </Button>
                        );
                    })}
                    <Typography alignSelf="center" color="text.secondary">{votes} votes</Typography>
                </Stack>
                {!userId && <Typography variant="body2" color="text.secondary">Sign in to vote and comment.</Typography>}
                {voteError && <Alert severity="error" sx={{ mt: 1 }}>{voteError}</Alert>}
                <Divider sx={{ my: 3 }} />
                <Typography variant="h6" fontWeight="bold" mb={2}>Comments ({comments.length})</Typography>
                <Stack spacing={1.5} mb={3}>
                    {comments.length === 0 && <Typography color="text.secondary">Be the first to comment on this doppel.</Typography>}
                    {comments.map(item => (
                        <Box key={item.id} sx={{ p: 2, borderRadius: 2, bgcolor: 'grey.50', border: '1px solid', borderColor: 'divider' }}>
                            <Typography variant="body2">{item.body}</Typography>
                            <Stack direction="row" alignItems="center" justifyContent="space-between">
                                <Typography variant="caption" color="text.secondary">
                                    {item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString() : 'Just now'}
                                </Typography>
                                {userId && item.createdBy !== userId && (
                                    <Button
                                        size="small"
                                        color="inherit"
                                        onClick={() => setReportTarget({
                                            targetType: 'comment',
                                            targetId: item.id,
                                            pairId: match.id,
                                            label: item.body,
                                        })}
                                    >
                                        Report
                                    </Button>
                                )}
                            </Stack>
                        </Box>
                    ))}
                </Stack>
                <Box component="form" onSubmit={submitComment}>
                    <TextField
                        label="Add a comment"
                        value={comment}
                        onChange={event => setComment(event.target.value)}
                        fullWidth
                        multiline
                        minRows={2}
                        disabled={!userId}
                        placeholder={userId ? 'What makes this pair work?' : 'Sign in to comment'}
                    />
                    <Box display="flex" justifyContent="flex-end" mt={1.5}>
                        <Button type="submit" variant="contained" disabled={!userId || !comment.trim() || submitting}>
                            {submitting ? 'Posting…' : 'Post Comment'}
                        </Button>
                    </Box>
                </Box>
                {commentError && <Alert severity="error" sx={{ mt: 2 }}>{commentError}</Alert>}
            </DialogContent>
        </Dialog>
        <ReportDialog target={reportTarget} db={db} userId={userId} onClose={() => setReportTarget(null)} />
        </>
    );
};

export default PairDetailDialog;
