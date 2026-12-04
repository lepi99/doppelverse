import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { COLLECTIONS, VOTE_TYPES, newAuditFields, voteDocumentId } from './firestoreSchema.js';
import { getCollectionRef, getNormalizedCollectionRef } from './firestoreRefs.js';

export function getVoteUpdate(match, userId) {
    const votes = Number.isFinite(match.votes) ? match.votes : 0;
    const votedBy = Array.isArray(match.votedBy) ? match.votedBy : [];
    if (votedBy.includes(userId)) {
        return { alreadyVoted: true, votes, votedBy };
    }
    return {
        alreadyVoted: false,
        votes: votes + 1,
        votedBy: [...votedBy, userId],
    };
}

/**
 * Handles voting on a match item.
 * @param {Firestore} db
 * @param {string} userId
 * @param {string} matchId
 * @returns {Promise<{success: boolean, newVotes: number | null}>}
 */
export const handleVote = async (db, userId, matchId, voteType = 'up') => {
    if (!db || !userId || !matchId) {
        console.error("Database, User ID, or Match ID not ready for voting.");
        return { success: false, newVotes: null };
    }
    if (!VOTE_TYPES.includes(voteType)) {
        console.error(`Unsupported vote type: ${voteType}`);
        return { success: false, newVotes: null };
    }

    const matchRef = doc(getCollectionRef(db), matchId);
    const pairRef = doc(getNormalizedCollectionRef(db, COLLECTIONS.pairs), matchId);

    try {
        const voteResult = await runTransaction(db, async (transaction) => {
            const targetType = 'pair';
            const reactionTypes = ['like', 'up'];
            const pairVoteRefs = reactionTypes.map(type => doc(
                getNormalizedCollectionRef(db, COLLECTIONS.votes),
                voteDocumentId(targetType, matchId, userId, type)
            ));
            const legacyVoteRefs = reactionTypes.map(type => doc(
                getNormalizedCollectionRef(db, COLLECTIONS.votes),
                voteDocumentId('legacyMatch', matchId, userId, type)
            ));
            const [
                matchSnapshot,
                pairSnapshot,
                ...voteSnapshots
            ] = await Promise.all([
                transaction.get(matchRef),
                transaction.get(pairRef),
                ...pairVoteRefs.map(ref => transaction.get(ref)),
                ...legacyVoteRefs.map(ref => transaction.get(ref)),
            ]);

            if (!matchSnapshot.exists() && !pairSnapshot.exists()) {
                throw new Error("Match no longer exists.");
            }

            const actualTargetType = pairSnapshot.exists() ? targetType : 'legacyMatch';
            const activeVoteSnapshots = actualTargetType === targetType
                ? voteSnapshots.slice(0, reactionTypes.length)
                : voteSnapshots.slice(reactionTypes.length);
            const activeVoteRefs = actualTargetType === targetType
                ? pairVoteRefs
                : legacyVoteRefs;
            const existingReactionIndices = activeVoteSnapshots
                .map((snapshot, index) => snapshot.exists() ? index : -1)
                .filter(index => index >= 0);
            const nextReactionIndex = reactionTypes.indexOf(voteType);
            const targetReactionExists = existingReactionIndices.includes(nextReactionIndex);
            const hadReaction = existingReactionIndices.length > 0;
            const pairData = pairSnapshot.data() || {};
            const legacyData = matchSnapshot.data() || {};
            const currentVotes = pairSnapshot.exists()
                ? Number(pairData.voteCounts?.up || 0) + Number(pairData.voteCounts?.like || 0)
                : Number(legacyData.votes || 0);

            if (targetReactionExists && existingReactionIndices.length === 1) {
                return { newVotes: currentVotes, alreadyVoted: true };
            }

            const auditTimestamp = serverTimestamp();
            const actualVoteRef = activeVoteRefs[nextReactionIndex];
            existingReactionIndices.forEach(index => {
                if (index !== nextReactionIndex) {
                    transaction.delete(activeVoteRefs[index]);
                }
            });
            if (!targetReactionExists) {
                transaction.set(actualVoteRef, {
                    id: actualVoteRef.id,
                    targetType: actualTargetType,
                    targetId: matchId,
                    userId,
                    type: voteType,
                    value: voteType === 'down' ? -1 : 1,
                    ...newAuditFields(userId, auditTimestamp),
                });
            }

            if (pairSnapshot.exists()) {
                const voteCounts = {
                    up: Number(pairData.voteCounts?.up || 0),
                    down: Number(pairData.voteCounts?.down || 0),
                    like: Number(pairData.voteCounts?.like || 0),
                };
                existingReactionIndices.forEach(index => {
                    voteCounts[reactionTypes[index]] = Math.max(
                        0,
                        voteCounts[reactionTypes[index]] - 1
                    );
                });
                voteCounts[voteType] = Math.max(0, voteCounts[voteType]) + 1;
                transaction.update(pairRef, {
                    voteCounts,
                    updatedBy: userId,
                    updatedAt: auditTimestamp,
                });
            }

            if (voteType !== 'down' && matchSnapshot.exists()) {
                const voteCounts = {
                    up: Number(legacyData.voteCounts?.up || 0),
                    down: Number(legacyData.voteCounts?.down || 0),
                    like: Number(legacyData.voteCounts?.like || 0),
                };
                existingReactionIndices.forEach(index => {
                    voteCounts[reactionTypes[index]] = Math.max(
                        0,
                        voteCounts[reactionTypes[index]] - 1
                    );
                });
                voteCounts[voteType] = Math.max(0, voteCounts[voteType]) + 1;
                const existingVoters = Array.isArray(legacyData.votedBy) ? legacyData.votedBy : [];
                const update = {
                    votes: Number(legacyData.votes || 0) + (hadReaction ? 0 : 1),
                    voteCounts,
                };
                if (voteType === 'up') {
                    update.votedBy = [...new Set([...existingVoters, userId])];
                } else {
                    update.votedBy = existingVoters.filter(voterId => voterId !== userId);
                }
                transaction.update(matchRef, update);
            }

            return {
                newVotes: hadReaction
                    ? currentVotes - (pairSnapshot.exists() ? existingReactionIndices.length - 1 : 0)
                    : currentVotes + 1,
                alreadyVoted: false,
                previousReactions: existingReactionIndices.map(index => reactionTypes[index]),
            };
        });
        return { success: true, ...voteResult };
    } catch (error) {
        console.error("Failed to update vote:", error);
        return {
            success: false,
            newVotes: null,
            errorCode: error?.code || 'vote-failed',
        };
    }
};
