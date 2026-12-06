// src/hooks/useFirebase.js
import { useFirebaseContext } from '../contexts/firebaseContextValue.js';

const FALLBACK_STATE = Object.freeze({
    db: null,
    user: null,
    userId: null,
    authReady: false,
    authError: '',
    isAdmin: false,
    userReactions: {},
    reactionsLoaded: false,
    recordReaction: () => {},
});

/**
 * Returns shared Firebase auth and user reaction state from FirebaseProvider.
 * Avoids attaching per-component auth listeners or triggering N+1 vote lookups.
 */
export const useFirebase = () => useFirebaseContext() || FALLBACK_STATE;
