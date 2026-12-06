// Firestore data helpers, split by concern. This barrel keeps existing imports working.
export { THEMES } from './themes.js';
export { getCollectionRef, getNormalizedCollectionRef } from './firestoreRefs.js';
export { buildKnownPeople } from './people.js';
export { fetchUserReactions, getVoteUpdate, handleRemoveVote, handleVote } from './votes.js';
export { deleteUserMatch, saveNewMatch, saveUserSuggestedMatch } from './matchWrites.js';
