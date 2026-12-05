import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ submitReport: vi.fn() }));

vi.mock('../utils/reports.js', async (importOriginal) => ({
    ...(await importOriginal()),
    submitReport: mocks.submitReport,
}));

import ReportDialog from './ReportDialog.jsx';

const db = { name: 'db' };
const target = { targetType: 'pair', targetId: 'p1', pairId: 'p1', label: 'Ann vs. Bob' };

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ReportDialog', () => {
    it('renders nothing visible without a target', () => {
        render(<ReportDialog target={null} db={db} userId="u1" onClose={() => {}} />);
        expect(screen.queryByText(/Report/)).not.toBeInTheDocument();
    });

    it('needs a reason, then files the report', async () => {
        mocks.submitReport.mockResolvedValue('pair_p1_u1');
        const user = userEvent.setup();
        render(<ReportDialog target={target} db={db} userId="u1" onClose={() => {}} />);

        expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
        await user.click(screen.getByRole('combobox', { name: /Reason/ }));
        await user.click(await screen.findByRole('option', { name: 'Spam or misleading' }));
        await user.type(screen.getByLabelText('Details (optional)'), 'fake photo');
        await user.click(screen.getByRole('button', { name: 'Send report' }));

        expect(mocks.submitReport).toHaveBeenCalledWith(db, 'u1', { ...target, reason: 'spam', details: 'fake photo' });
        expect(await screen.findByText(/Thanks/)).toBeInTheDocument();
    });

    it('explains a duplicate report', async () => {
        mocks.submitReport.mockRejectedValue(Object.assign(new Error('denied'), { code: 'permission-denied' }));
        const user = userEvent.setup();
        render(<ReportDialog target={target} db={db} userId="u1" onClose={() => {}} />);

        await user.click(screen.getByRole('combobox', { name: /Reason/ }));
        await user.click(await screen.findByRole('option', { name: 'Something else' }));
        await user.click(screen.getByRole('button', { name: 'Send report' }));

        expect(await screen.findByText(/already reported/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Send report' })).toBeEnabled();
    });
});
