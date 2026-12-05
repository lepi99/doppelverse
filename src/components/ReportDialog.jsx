import React, { useEffect, useState } from 'react';
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    MenuItem,
    TextField,
    Typography,
} from '@mui/material';
import { REPORT_DETAILS_MAX, REPORT_REASONS, submitReport } from '../utils/reports.js';

/**
 * Asks for a reason and files a report. `target` is
 * { targetType: 'pair' | 'comment', targetId, pairId, label } or null when closed.
 */
const ReportDialog = ({ target, db, userId, onClose }) => {
    const [reason, setReason] = useState('');
    const [details, setDetails] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [sent, setSent] = useState(false);

    useEffect(() => {
        setReason('');
        setDetails('');
        setError('');
        setSent(false);
    }, [target?.targetType, target?.targetId]);

    const submit = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        setError('');
        try {
            await submitReport(db, userId, { ...target, reason, details });
            setSent(true);
        } catch (err) {
            console.error('Unable to submit report:', err);
            setError(err?.code === 'permission-denied'
                ? 'You have already reported this, or it cannot be reported right now.'
                : 'Your report could not be sent. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={Boolean(target)} onClose={onClose} fullWidth maxWidth="xs">
            <DialogTitle>Report {target?.targetType === 'comment' ? 'comment' : 'this doppel'}</DialogTitle>
            {sent ? (
                <>
                    <DialogContent>
                        <Alert severity="success">Thanks. Our moderators will review your report.</Alert>
                    </DialogContent>
                    <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
                </>
            ) : (
                <form onSubmit={submit}>
                    <DialogContent>
                        <TextField
                            select
                            required
                            fullWidth
                            label="Reason"
                            value={reason}
                            onChange={event => setReason(event.target.value)}
                            margin="dense"
                        >
                            {REPORT_REASONS.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
                        </TextField>
                        <TextField
                            fullWidth
                            multiline
                            minRows={3}
                            label="Details (optional)"
                            value={details}
                            onChange={event => setDetails(event.target.value)}
                            margin="dense"
                            slotProps={{ htmlInput: { maxLength: REPORT_DETAILS_MAX } }}
                        />
                        <Typography variant="caption" color="text.secondary">
                            Reports are reviewed by admins. Content may be removed if it breaks the rules.
                        </Typography>
                        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={onClose}>Cancel</Button>
                        <Button type="submit" variant="contained" disabled={!reason || submitting}>
                            {submitting ? 'Sending…' : 'Send report'}
                        </Button>
                    </DialogActions>
                </form>
            )}
        </Dialog>
    );
};

export default ReportDialog;
