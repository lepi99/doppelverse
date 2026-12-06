import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, getIdTokenResult, getRedirectResult } from 'firebase/auth';
import { auth, db } from '../firebaseConfig.js';
import { fetchUserReactions } from '../utils/votes.js';
import { FirebaseContext, useFirebaseContext } from './firebaseContextValue.js';

export { FirebaseContext, useFirebaseContext };

export function useFirebaseState() {
    const [user, setUser] = useState(() => auth.currentUser);
    const [authReady, setAuthReady] = useState(false);
    const [authError, setAuthError] = useState('');
    const [isAdmin, setIsAdmin] = useState(false);
    const [userReactions, setUserReactions] = useState({});
    const [reactionsLoaded, setReactionsLoaded] = useState(false);

    useEffect(() => {
        let mounted = true;
        const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
            if (!mounted) return;
            setUser(nextUser);
            setIsAdmin(false);
            if (nextUser) {
                try {
                    const token = await getIdTokenResult(nextUser);
                    if (mounted) setIsAdmin(token.claims.admin === true);
                } catch (error) {
                    console.error('Failed to read authentication claims:', error);
                }
            }
            if (mounted) setAuthReady(true);
        });
        getRedirectResult(auth)
            .then((result) => {
                if (mounted && result?.user) setUser(result.user);
            })
            .catch((error) => {
                if (!mounted) return;
                console.error('Google redirect login failed:', error);
                setAuthError(error.message || 'Google sign-in could not be completed.');
            });
        return () => {
            mounted = false;
            unsubscribe();
        };
    }, []);

    const userId = user?.uid ?? null;

    // Load all reactions for the signed-in user once so cards do not trigger N+1 getDoc reads.
    useEffect(() => {
        if (!userId) {
            setUserReactions({});
            setReactionsLoaded(true);
            return undefined;
        }
        let cancelled = false;
        setReactionsLoaded(false);
        fetchUserReactions(db, userId)
            .then((reactions) => {
                if (!cancelled) {
                    setUserReactions(reactions);
                    setReactionsLoaded(true);
                }
            })
            .catch((error) => {
                console.error('Unable to load user reactions:', error);
                if (!cancelled) {
                    setUserReactions({});
                    setReactionsLoaded(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    const recordReaction = useCallback((targetId, reactionType) => {
        if (!targetId) return;
        if (reactionType === null) {
            setUserReactions((current) => {
                if (!(targetId in current)) return current;
                const next = { ...current };
                delete next[targetId];
                return next;
            });
            return;
        }
        if (reactionType !== 'up' && reactionType !== 'like') return;
        setUserReactions((current) => (
            current[targetId] === reactionType
                ? current
                : { ...current, [targetId]: reactionType }
        ));
    }, []);

    return useMemo(() => ({
        db,
        user,
        userId,
        authReady,
        authError,
        isAdmin,
        userReactions,
        reactionsLoaded,
        recordReaction,
    }), [user, userId, authReady, authError, isAdmin, userReactions, reactionsLoaded, recordReaction]);
}

export function FirebaseProvider({ children }) {
    const value = useFirebaseState();
    return (
        <FirebaseContext.Provider value={value}>
            {children}
        </FirebaseContext.Provider>
    );
}
