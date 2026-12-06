import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Link, Stack, Typography } from '@mui/material';
import { functions } from '../firebaseConfig.js';
import { fetchOpenReports, moderateReport, reasonLabel } from '../utils/reports.js';
import { pairPath } from '../utils/routes.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

const REMOVE_CONFIRMATION = {
    pair: 'Remove this doppel? It will be hidden from the site, search results and shared links.',
    comment: 'Delete this comment permanently?',
};

const ReportCard = ({ report, busy, onDismiss, onRequestRemove }) => {
    const createdAt = report.createdAt?.toDate ? report.createdAt.toDate().toLocaleString() : '';
    const targetName = report.targetType === 'comment' ? 'Comment' : 'Doppel';

    return (
        <Card variant="outlined">
            <CardContent>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center" mb={1}>
                    <Chip size="small" color="warning" label={reasonLabel(report.reason)} />
                    <Chip size="small" variant="outlined" label={targetName} />
                    {createdAt && <Typography variant="caption" color="text.secondary">{createdAt}</Typography>}
                </Stack>
                {report.targetLabel && (
                    <Typography variant="body2" sx={{ fontStyle: 'italic', wordBreak: 'break-word' }}>“{report.targetLabel}”</Typography>
                )}
                {report.details && (
                    <Typography variant="body2" color="text.secondary" mt={1} sx={{ wordBreak: 'break-word' }}>
                        Reporter says: {report.details}
                    </Typography>
                )}
                <Stack direction="row" spacing={1} alignItems="center" mt={2} flexWrap="wrap" useFlexGap>
                    {report.pairId && (
                        <Link href={pairPath(report.pairId)} target="_blank" rel="noopener" variant="body2">
                            View doppel
                        </Link>
                    )}
                    <Box flexGrow={1} />
                    <Button size="small" variant="outlined" disabled={busy} onClick={() => onDismiss(report)}>Dismiss</Button>
                    <Button size="small" variant="contained" color="error" disabled={busy} onClick={() => onRequestRemove(report)}>
                        {report.targetType === 'comment' ? 'Delete comment' : 'Remove doppel'}
                    </Button>
                </Stack>
            </CardContent>
        </Card>
    );
};

// Admin queue of open reports; the Cloud Function checks the admin claim again before acting.
const ModerationTab = ({ db, userId }) => {
    const [reports, setReports] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busyId, setBusyId] = useState(null);
    const [pendingRemove, setPendingRemove] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setReports(await fetchOpenReports(db));
        } catch (err) {
            console.error('Unable to load reports:', err);
            setError('Failed to load reports. Check that you are an admin and the reports index is deployed.');
        } finally {
            setLoading(false);
        }
    }, [db]);

    useEffect(() => {
        if (!db || !userId) {
            setLoading(false);
            return;
        }
        load();
    }, [db, userId, load]);

    const handleAction = async (report, action) => {
        setBusyId(report.id);
        setNotice('');
        setError('');
        try {
            await moderateReport(functions, { reportId: report.id, action });
            // Removing content also closes the other open reports about it, so reload the queue.
            await load();
            setNotice(action === 'remove' ? 'Content removed and its reports closed.' : 'Report dismissed.');
        } catch (err) {
            console.error('Unable to moderate report:', err);
            setError(err?.message || 'That action failed. Please try again.');
        } finally {
            setBusyId(null);
        }
    };

    if (!userId) {
        return <Alert severity="warning">Please log in to review reports.</Alert>;
    }

    return (
        <Box>
            <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
                <Typography variant="h4" component="h1" fontWeight="bold" color="text.primary">Moderation queue</Typography>
                <Button variant="outlined" onClick={load} disabled={loading}>Refresh</Button>
            </Stack>
            {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {loading ? (
                <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
            ) : reports.length === 0 ? (
                !error && <Alert severity="info">No open reports. 🎉</Alert>
            ) : (
                <Stack spacing={2}>
                    {reports.map(report => (
                        <ReportCard
                            key={report.id}
                            report={report}
                            busy={busyId === report.id}
                            onDismiss={(item) => handleAction(item, 'dismiss')}
                            onRequestRemove={setPendingRemove}
                        />
                    ))}
                </Stack>
            )}
            <ConfirmDialog
                open={Boolean(pendingRemove)}
                title={pendingRemove?.targetType === 'comment' ? 'Delete reported comment?' : 'Remove reported doppel?'}
                message={REMOVE_CONFIRMATION[pendingRemove?.targetType] || 'Remove this content?'}
                confirmLabel={pendingRemove?.targetType === 'comment' ? 'Delete comment' : 'Remove doppel'}
                busy={Boolean(pendingRemove && busyId === pendingRemove.id)}
                onConfirm={() => {
                    const target = pendingRemove;
                    setPendingRemove(null);
                    if (target) handleAction(target, 'remove');
                }}
                onCancel={() => setPendingRemove(null)}
            />
        </Box>
    );
};

export default ModerationTab;
