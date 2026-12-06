import React, { useCallback, useState } from 'react';
import Head from 'next/head';
import { FirebaseProvider } from './contexts/FirebaseContext.jsx';
import { useFirebase } from './hooks/useFirebase.js';
import { useRoute } from './hooks/useRoute.js';
import { buildBrowseUrl } from './utils/routes.js';
import { TAB_THEMES } from './config/tabConfig.js';
import HomeTab from './tabs/HomeTab.jsx';
import Auth from './components/Auth.jsx';
import Logo from './components/Logo.jsx';
import TabBar from './components/TabBar.jsx';
import { Alert, Snackbar, Box, Paper, CircularProgress, Typography } from '@mui/material';

// Code-split non-default tabs, admin screens, and the detail dialog so the initial bundle stays lean.
const BrowseDoublesTab = React.lazy(() => import('./tabs/BrowseDoublesTab.jsx'));
const CreateDoubleTab = React.lazy(() => import('./tabs/CreateDoubleTab.jsx'));
const SuggestDoubleTab = React.lazy(() => import('./tabs/SuggestDoubleTab.jsx'));
const CharacterUploader = React.lazy(() => import('./components/CharacterUploader.jsx'));
const VisualizeTab = React.lazy(() => import('./tabs/VisualizeTab.jsx'));
const ModerationTab = React.lazy(() => import('./tabs/ModerationTab.jsx'));
const PairDetailDialog = React.lazy(() => import('./components/PairDetailDialog.jsx'));

// Development-only seeding helper; the dead branch is dropped from production builds.
const DevSeedPanel = process.env.NODE_ENV === 'development'
    ? React.lazy(() => import('./components/DevSeedPanel.jsx'))
    : null;

const TabFallback = (
    <Box display="flex" justifyContent="center" alignItems="center" py={6}>
        <CircularProgress />
    </Box>
);

// --- Main Application Shell (Router) ---
const AppContent = () => {
    const { db, user, authReady, authError, isAdmin } = useFirebase();
    const { activeTab, setActiveTab, selectedPair, openPair, closePair, pairError, dismissPairError, pageTitle } = useRoute({ db, authReady, isAdmin });
    const [deletedPairIds, setDeletedPairIds] = useState(() => new Set());
    const [browseKey, setBrowseKey] = useState(0);
    const activeTheme = TAB_THEMES[activeTab] || TAB_THEMES.home;

    const handleSelectTag = useCallback((tag) => {
        if (!tag) return;
        if (selectedPair) closePair();
        const url = buildBrowseUrl({ tag });
        window.history.pushState(null, '', url);
        setActiveTab('explorer');
        setBrowseKey((count) => count + 1);
    }, [closePair, selectedPair, setActiveTab]);

    const handlePairDeleted = useCallback((pairId) => {
        if (pairId) {
            setDeletedPairIds((current) => {
                const next = new Set(current);
                next.add(pairId);
                return next;
            });
        }
        closePair();
    }, [closePair]);

    const renderTab = () => {
        if (!authReady) {
            return (
                <Box textAlign="center" py={8}>
                    <CircularProgress size={60} sx={{ mb: 2 }} />
                    <Typography color="text.secondary" fontWeight="medium">Initializing database and user authentication...</Typography>
                </Box>
            );
        }

        const tabProps = {
            db,
            userId: user ? user.uid : null,
            authReady,
            onOpenPair: openPair,
            onTagClick: handleSelectTag,
            pairOpen: Boolean(selectedPair),
            deletedPairIds,
        };

        switch (activeTab) {
            case 'home':
                return <HomeTab {...tabProps} />;
            case 'explorer':
                return <BrowseDoublesTab key={browseKey} {...tabProps} />;
            case 'single':
                return <CreateDoubleTab {...tabProps} />;
            case 'double':
                return <SuggestDoubleTab {...tabProps} />;
            case 'upload':
                return <CharacterUploader {...tabProps} />;
            case 'visualize':
                return <VisualizeTab {...tabProps} />;
            case 'moderation':
                return <ModerationTab {...tabProps} />;
            default:
                return <HomeTab {...tabProps} />;
        }
    };

    return (
        <Box minHeight="100vh" p={{ xs: 2, sm: 4 }} display="flex" justifyContent="center" alignItems="flex-start" sx={{ background: 'linear-gradient(135deg, #f3f4f6 0%, #e0e7ff 100%)' }}>
            {/* The single owner of <title>; it follows the active tab or open pair. */}
            <Head>
                <title>{pageTitle}</title>
            </Head>
            <Box width="100%" maxWidth={1200} boxShadow={6} borderRadius={4} bgcolor="#fff" p={{ xs: 2, sm: 4 }}>
                <Box display="flex" alignItems={{ xs: 'flex-start', sm: 'center' }} flexDirection={{ xs: 'column', sm: 'row' }} gap={{ xs: 2, sm: 0 }} mb={2}>
                    <Logo />
                    <Box flexGrow={1} />
                    {authReady && (
                        <Box width={{ xs: '100%', sm: 'auto' }}>
                            <Auth user={user} authError={authError} />
                        </Box>
                    )}
                </Box>
                <Box id="auth-status" color="text.secondary" fontSize={12} mb={4}>
                    {user ? `Signed in as ${user.displayName || user.email} | Database ready` : authReady ? 'Database ready — sign in to vote or create doppels' : 'Connecting to database...'}
                </Box>

                <TabBar activeTab={activeTab} activeTheme={activeTheme} isAdmin={isAdmin} onSelect={setActiveTab} />

                {/* Tab Content: wrap all tab pages in consistent Paper/Card styling */}
                <Paper
                    elevation={0}
                    sx={{
                        borderRadius: 3,
                        border: '1px solid',
                        borderColor: activeTheme.mid,
                        boxShadow: `0 18px 45px ${activeTheme.mid}`,
                        background: activeTheme.background,
                        p: { xs: 2, sm: 4 },
                        minHeight: 300,
                        '--tab-accent': activeTheme.accent,
                        '--tab-soft': activeTheme.soft,
                        '& > h4': {
                            color: 'var(--tab-accent)',
                        },
                        '& .MuiCard-outlined': {
                            borderColor: activeTheme.mid,
                            backgroundColor: 'rgba(255, 255, 255, 0.88)',
                        },
                        '& .MuiDivider-root': {
                            borderColor: activeTheme.mid,
                        },
                    }}
                >
                    <React.Suspense fallback={TabFallback}>
                        {renderTab()}
                    </React.Suspense>
                </Paper>
                {DevSeedPanel && (
                    <React.Suspense fallback={null}>
                        <DevSeedPanel db={db} user={user} />
                    </React.Suspense>
                )}
            </Box>
            {selectedPair && (
                <React.Suspense fallback={null}>
                    <PairDetailDialog
                        match={selectedPair}
                        open={Boolean(selectedPair)}
                        onClose={closePair}
                        onTagClick={handleSelectTag}
                        onDeleted={handlePairDeleted}
                        db={db}
                        userId={user?.uid || null}
                    />
                </React.Suspense>
            )}
            <Snackbar open={Boolean(pairError)} autoHideDuration={6000} onClose={dismissPairError}>
                <Alert severity="warning" onClose={dismissPairError} sx={{ width: '100%' }}>{pairError}</Alert>
            </Snackbar>
        </Box>
    );
};

const App = () => (
    <FirebaseProvider>
        <AppContent />
    </FirebaseProvider>
);

export default App;
