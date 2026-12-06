import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';

/**
 * Reusable accessible MUI confirmation dialog (replaces native window.confirm).
 */
const ConfirmDialog = ({
    open,
    title = 'Are you sure?',
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    confirmColor = 'error',
    busy = false,
    onConfirm,
    onCancel,
}) => (
    <Dialog open={open} onClose={() => !busy && onCancel?.()} maxWidth="xs" fullWidth>
        <DialogTitle>{title}</DialogTitle>
        {message && (
            <DialogContent>
                <DialogContentText>{message}</DialogContentText>
            </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
            <Button variant="contained" color={confirmColor} onClick={onConfirm} disabled={busy}>
                {busy ? 'Working…' : confirmLabel}
            </Button>
        </DialogActions>
    </Dialog>
);

export default ConfirmDialog;
