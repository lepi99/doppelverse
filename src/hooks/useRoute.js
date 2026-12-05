import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { getCollectionRef } from '../utils/firestoreUtils.js';
import { isHiddenByModeration } from '../utils/moderation.js';
import { pairPath, pairTitle, parseLocation, TAB_TITLES, tabPath } from '../utils/routes.js';

/**
 * Keeps the active tab and the open pair in sync with the browser URL
 * (/, /browse, /create, /suggest, /pair/:id) using the History API, so every
 * view has a shareable link and the back button works.
 */
export function useRoute({ db, authReady, isAdmin }) {
    const [activeTab, setActiveTabState] = useState('home');
    const [selectedPair, setSelectedPair] = useState(null);
    const [pendingPairId, setPendingPairId] = useState(null);
    const [pairError, setPairError] = useState('');

    // Read the URL after mount (the static export renders the home tab first) and follow back/forward.
    useEffect(() => {
        let first = true;
        const apply = () => {
            const { tab, pairId } = parseLocation(window.location.pathname);
            if (pairId) {
                setPendingPairId(pairId);
                if (first) setActiveTabState(tab);
            } else {
                setPendingPairId(null);
                setSelectedPair(null);
                setActiveTabState(tab);
            }
            first = false;
        };
        apply();
        window.addEventListener('popstate', apply);
        return () => window.removeEventListener('popstate', apply);
    }, []);

    // Load the pair named by a /pair/:id URL.
    useEffect(() => {
        if (!pendingPairId || !db || !authReady) return undefined;
        if (selectedPair?.id === pendingPairId) return undefined;
        let cancelled = false;
        getDoc(doc(getCollectionRef(db), pendingPairId))
            .then((snapshot) => {
                if (cancelled) return;
                if (snapshot.exists() && (isAdmin || !isHiddenByModeration(snapshot.data()))) {
                    setSelectedPair({ id: snapshot.id, ...snapshot.data() });
                    setPairError('');
                } else {
                    setPairError('That doppel could not be found. It may have been removed.');
                    window.history.replaceState(null, '', tabPath('home'));
                    setPendingPairId(null);
                }
            })
            .catch((error) => {
                if (cancelled) return;
                console.error('Unable to load pair:', error);
                setPairError('That doppel could not be loaded right now.');
                window.history.replaceState(null, '', tabPath('home'));
                setPendingPairId(null);
            });
        return () => { cancelled = true; };
    }, [db, authReady, isAdmin, pendingPairId, selectedPair?.id]);

    // Admin-only tabs fall back to home once we know the user is not an admin.
    useEffect(() => {
        if (authReady && !isAdmin && (activeTab === 'upload' || activeTab === 'visualize' || activeTab === 'moderation')) {
            setActiveTabState('home');
            window.history.replaceState(null, '', tabPath('home'));
        }
    }, [activeTab, authReady, isAdmin]);

    const pageTitle = selectedPair ? pairTitle(selectedPair) : (TAB_TITLES[activeTab] || TAB_TITLES.home);

    const setActiveTab = useCallback((tab) => {
        setActiveTabState(tab);
        if (window.location.pathname !== tabPath(tab)) {
            window.history.pushState(null, '', tabPath(tab));
        }
    }, []);

    const openPair = useCallback((match) => {
        if (!match?.id) return;
        setPairError('');
        setSelectedPair(match);
        setPendingPairId(match.id);
        window.history.pushState({ pair: true }, '', pairPath(match.id));
    }, []);

    const closePair = useCallback(() => {
        setSelectedPair(null);
        setPendingPairId(null);
        if (window.history.state?.pair) {
            window.history.back();
        } else {
            window.history.replaceState(null, '', tabPath(activeTab));
        }
    }, [activeTab]);

    const dismissPairError = useCallback(() => setPairError(''), []);

    return { activeTab, setActiveTab, selectedPair, openPair, closePair, pairError, dismissPairError, pageTitle };
}
