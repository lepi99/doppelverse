// src/hooks/useFirebase.js
import { useState, useEffect } from 'react';
import { onAuthStateChanged, getIdTokenResult, getRedirectResult } from 'firebase/auth';
import { auth, db } from '../firebaseConfig';

/**
 * Custom hook to initialize Firebase and manage user authentication state.
 * @returns {{db: Firestore, user: User | null, authReady: boolean}}
 */
export const useFirebase = () => {
    const [user, setUser] = useState(() => auth.currentUser);
    const [authReady, setAuthReady] = useState(false);
    const [authError, setAuthError] = useState('');
    const [isAdmin, setIsAdmin] = useState(false);

    useEffect(() => {
        let mounted = true;
        const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
            setUser(nextUser);
            setIsAdmin(false);
            if (nextUser) {
                try {
                    const token = await getIdTokenResult(nextUser);
                    setIsAdmin(token.claims.admin === true);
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

    return { db, user, userId: user?.uid ?? null, authReady, authError, isAdmin };
};
