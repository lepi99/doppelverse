import React, { useCallback, useEffect, useState } from 'react';
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    limit,
    onSnapshot,
    query,
    serverTimestamp,
    setDoc,
    updateDoc,
    where,
} from 'firebase/firestore';
import {
    Alert,
    Avatar,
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
import { storage } from '../firebaseConfig.js';
import { deleteUserMatch, getNormalizedCollectionRef, handleRemoveVote, handleVote } from '../utils/firestoreUtils.js';
import { COLLECTIONS, newAuditFields } from '../utils/firestoreSchema.js';
import { isHiddenByModeration } from '../utils/moderation.js';
import { pairPath } from '../utils/routes.js';
import { useFirebase } from '../hooks/useFirebase.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import ReportDialog from './ReportDialog.jsx';

const MAX_COMMENT_LENGTH = 2000;

const VOTE_OPTIONS = [
    { type: 'like', label: 'Like', icon: '👍', reactionType: 'like' },
    { type: 'doppel', label: 'Doppel', icon: '✨', reactionType: 'up' },
];

function isEditedComment(item) {
    const createdMs = item?.createdAt?.toMillis?.();
    const updatedMs = item?.updatedAt?.toMillis?.();
    return Boolean(createdMs && updatedMs && updatedMs - createdMs > 1000);
}

function displayAuthorName(user) {
    if (!user) return 'Community member';
    if (user.displayName) return user.displayName;
    if (user.email) return user.email.split('@')[0];
    return 'Community member';
}

const PairDetailDialog = ({ match, open, onClose, onTagClick, onDeleted, db, userId }) => {
    const [comments, setComments] = useState([]);
    const [comment, setComment] = useState('');
    const [editingCommentId, setEditingCommentId] = useState(null);
    const [editingBody, setEditingBody] = useState('');
    const [commentBusyId, setCommentBusyId] = useState(null);
    const [voteError, setVoteError] = useState('');
    const [voteBusy, setVoteBusy] = useState(false);
    const [commentError, setCommentError] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deletingPair, setDeletingPair] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [votes, setVotes] = useState(match?.votes || 0);
    const [voteCounts, setVoteCounts] = useState(match?.voteCounts || null);
    const [votedType, setVotedType] = useState(null);
    const [shareStatus, setShareStatus] = useState('');
    const [reportTarget, setReportTarget] = useState(null);
    const [confirmAction, setConfirmAction] = useState(null);
    const { user, userReactions, reactionsLoaded, recordReaction } = useFirebase();
    const cachedReaction = userId && match?.id ? userReactions?.[match.id] || null : null;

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
        setVoteCounts(match?.voteCounts || null);
        setVoteError('');
        setCommentError('');
        setDeleteError('');
        setConfirmAction(null);
        setEditingCommentId(null);
        setEditingBody('');
        if (!open || !db || !userId || !match?.id) {
            setVotedType(null);
            return undefined;
        }
        if (reactionsLoaded) {
            setVotedType(cachedReaction || (match.votedBy?.includes(userId) ? 'up' : null));
            return undefined;
        }

        let cancelled = false;
        setVotedType(match.votedBy?.includes(userId) ? 'up' : null);
        const voteTypes = ['up', 'like'];
        Promise.all(voteTypes.flatMap(type => [
            getDoc(doc(collection(db, COLLECTIONS.votes), `pair_${match.id}_${userId}_${type}`)),
            getDoc(doc(collection(db, COLLECTIONS.votes), `legacyMatch_${match.id}_${userId}_${type}`)),
        ])).then(snapshots => {
            if (cancelled) return;
            const nextTypes = new Set();
            snapshots.forEach((snapshot, index) => {
                if (snapshot.exists()) nextTypes.add(voteTypes[Math.floor(index / 2)]);
            });
            setVotedType(nextTypes.has('up') ? 'up' : nextTypes.has('like') ? 'like' : null);
        }).catch(error => {
            console.error('Unable to load vote state:', error);
        });
        return () => { cancelled = true; };
    }, [cachedReaction, db, match, open, reactionsLoaded, userId]);

    const castVote = useCallback(async (type) => {
        if (!userId || !match?.id || voteBusy) return;
        setVoteError('');
        setVoteBusy(true);
        const voteType = type === 'doppel' ? 'up' : 'like';
        try {
            // Clicking the currently selected reaction toggles it off (unvote).
            if (votedType === voteType) {
                const result = await handleRemoveVote(db, userId, match.id);
                if (!result.success) {
                    setVoteError(`Your vote could not be removed (${result.errorCode || 'unvote-failed'}). Please try again.`);
                } else {
                    setVotedType(null);
                    setVotes(result.newVotes);
                    if (result.voteCounts) setVoteCounts(result.voteCounts);
                    recordReaction?.(match.id, null);
                }
                return;
            }

            const previousType = votedType;
            const result = await handleVote(db, userId, match.id, voteType);
            if (!result.success) {
                setVoteError(`Your vote could not be recorded (${result.errorCode || 'vote-failed'}). Please try again.`);
            } else {
                setVotedType(voteType);
                setVotes(result.newVotes);
                setVoteCounts((current) => {
                    if (!current) return current;
                    const next = { up: Number(current.up || 0), down: Number(current.down || 0), like: Number(current.like || 0) };
                    if (previousType && next[previousType] > 0) next[previousType] -= 1;
                    next[voteType] = (next[voteType] || 0) + 1;
                    return next;
                });
                recordReaction?.(match.id, voteType);
            }
        } finally {
            setVoteBusy(false);
        }
    }, [db, match?.id, recordReaction, userId, voteBusy, votedType]);

    const submitComment = async (event) => {
        event.preventDefault();
        const body = comment.trim();
        if (!userId || !body || body.length > MAX_COMMENT_LENGTH || !match?.id) return;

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
                    authorName: displayAuthorName(user),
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

    const saveCommentEdit = async (commentId) => {
        const nextBody = editingBody.trim();
        if (!userId || !nextBody || nextBody.length > MAX_COMMENT_LENGTH || !commentId) return;
        setCommentBusyId(commentId);
        setCommentError('');
        try {
            await updateDoc(doc(getNormalizedCollectionRef(db, COLLECTIONS.comments), commentId), {
                body: nextBody,
                updatedBy: userId,
                updatedAt: serverTimestamp(),
            });
            setEditingCommentId(null);
            setEditingBody('');
        } catch (error) {
            console.error('Unable to edit comment:', error);
            setCommentError('Your comment could not be updated. Please try again.');
        } finally {
            setCommentBusyId(null);
        }
    };

    const deleteOwnComment = async (commentId) => {
        if (!userId || !commentId) return;
        setCommentBusyId(commentId);
        setCommentError('');
        try {
            await deleteDoc(doc(getNormalizedCollectionRef(db, COLLECTIONS.comments), commentId));
        } catch (error) {
            console.error('Unable to delete comment:', error);
            setCommentError('Your comment could not be deleted. Please try again.');
        } finally {
            setCommentBusyId(null);
        }
    };

    const handleDeletePair = async () => {
        if (!userId || !match?.id || deletingPair) return;
        setDeletingPair(true);
        setDeleteError('');
        try {
            await deleteUserMatch(db, storage, userId, match);
            if (onDeleted) {
                onDeleted(match.id);
            } else {
                onClose?.();
            }
        } catch (error) {
            console.error('Unable to delete doppel:', error);
            setDeleteError('This doppel could not be deleted. Please try again.');
        } finally {
            setDeletingPair(false);
        }
    };

    const handleConfirmAction = async () => {
        const pending = confirmAction;
        setConfirmAction(null);
        if (!pending) return;
        if (pending.kind === 'comment') {
            await deleteOwnComment(pending.commentId);
        } else if (pending.kind === 'pair') {
            await handleDeletePair();
        }
    };

    if (!match) return null;

    const firstImage = match.famousImageUrl || undefined;
    const secondImage = match.userImageUrl || undefined;
    const hasTwoPhotos = match.matchType === 'user_suggested' || Boolean(firstImage);
    const isCreator = Boolean(userId && (match.creatorId === userId || match.createdBy === userId));
    const title = match.matchType === 'user_suggested'
        ? `${match.celebrityName} vs. ${match.candidateName || 'Candidate'}`
        : match.celebrityName;

    const likeCount = Number(voteCounts?.like || 0);
    const doppelCount = Number(voteCounts?.up || 0);
    const hasBreakdown = voteCounts && (likeCount > 0 || doppelCount > 0);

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
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                <Box>
                    <Typography variant="h5" fontWeight="bold">{title}</Typography>
                    <Typography variant="body2" color="text.secondary">{match.themeName}</Typography>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center">
                    <Button size="small" variant="outlined" onClick={sharePair}>{shareStatus || 'Share'}</Button>
                    {isCreator ? (
                        <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            disabled={deletingPair}
                            onClick={() => setConfirmAction({ kind: 'pair' })}
                        >
                            {deletingPair ? 'Deleting…' : 'Delete doppel'}
                        </Button>
                    ) : (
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
                    )}
                    <IconButton aria-label="Close pair details" onClick={onClose}>×</IconButton>
                </Stack>
            </DialogTitle>
            <DialogContent dividers>
                {deleteError && <Alert severity="error" sx={{ mb: 2 }}>{deleteError}</Alert>}
                {isHiddenByModeration(match) && (
                    <Alert severity="warning" sx={{ mb: 2 }}>This doppel was removed by moderators and is only visible to admins.</Alert>
                )}
                {hasTwoPhotos ? (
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
                ) : (
                    <Box sx={{ maxWidth: 420, mx: 'auto' }}>
                        <Box component="img" src={secondImage || firstImage} alt={match.celebrityName || 'Doppel photo'} sx={{ width: '100%', height: 340, objectFit: 'cover', borderRadius: 2, bgcolor: 'grey.100', display: 'block' }} />
                        <Typography align="center" fontWeight="bold" mt={1}>
                            Matched with {match.celebrityName}
                        </Typography>
                    </Box>
                )}
                <Typography color="text.secondary" sx={{ lineHeight: 1.7, mt: 3 }}>{match.analysis || 'No description provided.'}</Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mt={2}>
                    {match.customTags?.map(tag => (
                        <Chip
                            key={tag}
                            label={tag}
                            size="small"
                            clickable={Boolean(onTagClick)}
                            onClick={onTagClick ? () => onTagClick(tag) : undefined}
                        />
                    ))}
                </Stack>
                <Divider sx={{ my: 3 }} />
                <Typography variant="h6" fontWeight="bold" mb={1.5}>How would you rate this match?</Typography>
                {votedType && (
                    <Chip
                        color={votedType === 'up' ? 'secondary' : 'primary'}
                        label={`Your reaction: ${votedType === 'up' ? '✨ Doppel' : '👍 Like'} (click again to remove)`}
                        sx={{ mb: 1.5, fontWeight: 'bold' }}
                    />
                )}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} mb={1} alignItems={{ sm: 'center' }}>
                    {VOTE_OPTIONS.map(option => {
                        const isSelected = votedType === option.reactionType;
                        const color = option.type === 'doppel' ? 'secondary' : 'primary';
                        return (
                            <Button
                                key={option.type}
                                variant={isSelected ? 'contained' : 'outlined'}
                                color={color}
                                disabled={!userId || voteBusy}
                                aria-pressed={isSelected}
                                onClick={() => castVote(option.type)}
                                sx={{
                                    minWidth: 130,
                                    borderWidth: 2,
                                    fontWeight: isSelected ? 800 : 600,
                                    '&:hover': { borderWidth: 2 },
                                    ...(isSelected && { boxShadow: 3 }),
                                }}
                            >
                                {option.icon} {option.label}
                                {isSelected ? ' ✓' : ''}
                            </Button>
                        );
                    })}
                    <Typography color="text.secondary">
                        {votes} {votes === 1 ? 'vote' : 'votes'}
                        {hasBreakdown ? ` (👍 ${likeCount} · ✨ ${doppelCount})` : ''}
                    </Typography>
                </Stack>
                {!userId && <Typography variant="body2" color="text.secondary">Sign in to vote and comment.</Typography>}
                {voteError && <Alert severity="error" sx={{ mt: 1 }}>{voteError}</Alert>}
                <Divider sx={{ my: 3 }} />
                <Typography variant="h6" fontWeight="bold" mb={2}>Comments ({comments.length})</Typography>
                <Stack spacing={1.5} mb={3}>
                    {comments.length === 0 && <Typography color="text.secondary">Be the first to comment on this doppel.</Typography>}
                    {comments.map(item => {
                        const author = item.authorName || 'Community member';
                        const isAuthor = Boolean(userId && item.createdBy === userId);
                        const isEditing = editingCommentId === item.id;
                        const isBusy = commentBusyId === item.id;
                        return (
                            <Box key={item.id} sx={{ p: 2, borderRadius: 2, bgcolor: 'grey.50', border: '1px solid', borderColor: 'divider' }}>
                                <Stack direction="row" spacing={1} alignItems="center" mb={0.75}>
                                    <Avatar sx={{ width: 24, height: 24, fontSize: '0.75rem', bgcolor: isAuthor ? 'primary.main' : 'grey.500' }}>
                                        {author[0]?.toUpperCase() || '?'}
                                    </Avatar>
                                    <Typography variant="subtitle2" fontWeight="bold">{author}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        · {item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString() : 'Just now'}
                                        {isEditedComment(item) ? ' · (edited)' : ''}
                                    </Typography>
                                </Stack>
                                {isEditing ? (
                                    <Stack spacing={1} mt={1}>
                                        <TextField
                                            label="Edit comment"
                                            value={editingBody}
                                            onChange={(e) => setEditingBody(e.target.value)}
                                            multiline
                                            minRows={2}
                                            fullWidth
                                            size="small"
                                            inputProps={{ maxLength: MAX_COMMENT_LENGTH }}
                                            helperText={`${editingBody.length} / ${MAX_COMMENT_LENGTH}`}
                                        />
                                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                                            <Button size="small" onClick={() => { setEditingCommentId(null); setEditingBody(''); }} disabled={isBusy}>
                                                Cancel
                                            </Button>
                                            <Button
                                                size="small"
                                                variant="contained"
                                                disabled={!editingBody.trim() || isBusy}
                                                onClick={() => saveCommentEdit(item.id)}
                                            >
                                                {isBusy ? 'Saving…' : 'Save'}
                                            </Button>
                                        </Stack>
                                    </Stack>
                                ) : (
                                    <>
                                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{item.body}</Typography>
                                        <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={0.5} mt={0.5}>
                                            {isAuthor && (
                                                <>
                                                    <Button
                                                        size="small"
                                                        disabled={isBusy}
                                                        onClick={() => { setEditingCommentId(item.id); setEditingBody(item.body || ''); }}
                                                    >
                                                        Edit
                                                    </Button>
                                                    <Button
                                                        size="small"
                                                        color="error"
                                                        disabled={isBusy}
                                                        onClick={() => setConfirmAction({ kind: 'comment', commentId: item.id })}
                                                    >
                                                        Delete
                                                    </Button>
                                                </>
                                            )}
                                            {userId && !isAuthor && (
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
                                    </>
                                )}
                            </Box>
                        );
                    })}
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
                        inputProps={{ maxLength: MAX_COMMENT_LENGTH }}
                        helperText={userId ? `${comment.length} / ${MAX_COMMENT_LENGTH}` : undefined}
                        placeholder={userId ? 'What makes this pair work?' : 'Sign in to comment'}
                    />
                    <Box display="flex" justifyContent="flex-end" mt={1.5}>
                        <Button type="submit" variant="contained" disabled={!userId || !comment.trim() || comment.trim().length > MAX_COMMENT_LENGTH || submitting}>
                            {submitting ? 'Posting…' : 'Post Comment'}
                        </Button>
                    </Box>
                </Box>
                {commentError && <Alert severity="error" sx={{ mt: 2 }}>{commentError}</Alert>}
            </DialogContent>
        </Dialog>
        <ConfirmDialog
            open={Boolean(confirmAction)}
            title={confirmAction?.kind === 'pair' ? 'Delete doppel?' : 'Delete comment?'}
            message={confirmAction?.kind === 'pair'
                ? 'Delete this doppel permanently? This cannot be undone.'
                : 'Delete this comment permanently?'}
            confirmLabel={confirmAction?.kind === 'pair' ? 'Delete doppel' : 'Delete comment'}
            onConfirm={handleConfirmAction}
            onCancel={() => setConfirmAction(null)}
        />
        <ReportDialog target={reportTarget} db={db} userId={userId} onClose={() => setReportTarget(null)} />
        </>
    );
};

export default PairDetailDialog;
