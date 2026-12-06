import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ fetchOpenReports: vi.fn(), moderateReport: vi.fn() }));

vi.mock('../firebaseConfig.js', () => ({ functions: { fake: 'functions' } }));
vi.mock('../utils/reports.js', async (importOriginal) => ({
    ...(await importOriginal()),
    fetchOpenReports: mocks.fetchOpenReports,
    moderateReport: mocks.moderateReport,
}));

import ModerationTab from './ModerationTab.jsx';

const db = { name: 'db' };
const report = (overrides = {}) => ({
    id: 'pair_p1_u2',
    targetType: 'pair',
    targetId: 'p1',
    pairId: 'p1',
    targetLabel: 'Ann vs. Bob',
    reason: 'spam',
    details: 'looks fake',
    ...overrides,
});

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ModerationTab', () => {
    it('asks signed-out visitors to log in without querying', () => {
        render(<ModerationTab db={db} userId={null} />);
        expect(screen.getByText(/Please log in/)).toBeInTheDocument();
        expect(mocks.fetchOpenReports).not.toHaveBeenCalled();
    });

    it('lists open reports with a link to the doppel', async () => {
        mocks.fetchOpenReports.mockResolvedValue([report()]);
        render(<ModerationTab db={db} userId="a1" />);

        expect(await screen.findByText('Spam or misleading')).toBeInTheDocument();
        expect(screen.getByText(/Ann vs\. Bob/)).toBeInTheDocument();
        expect(screen.getByText(/looks fake/)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'View doppel' })).toHaveAttribute('href', '/pair/p1');
    });

    it('explains an empty queue', async () => {
        mocks.fetchOpenReports.mockResolvedValue([]);
        render(<ModerationTab db={db} userId="a1" />);
        expect(await screen.findByText(/No open reports/)).toBeInTheDocument();
    });

    it('dismisses a report and reloads the queue', async () => {
        mocks.fetchOpenReports.mockResolvedValueOnce([report()]).mockResolvedValueOnce([]);
        mocks.moderateReport.mockResolvedValue({ closedCount: 1 });
        const user = userEvent.setup();
        render(<ModerationTab db={db} userId="a1" />);

        await user.click(await screen.findByRole('button', { name: 'Dismiss' }));

        expect(mocks.moderateReport).toHaveBeenCalledWith({ fake: 'functions' }, { reportId: 'pair_p1_u2', action: 'dismiss' });
        expect(await screen.findByText('Report dismissed.')).toBeInTheDocument();
        expect(await screen.findByText(/No open reports/)).toBeInTheDocument();
    });

    it('only removes content after confirmation', async () => {
        mocks.fetchOpenReports.mockResolvedValue([report()]);
        mocks.moderateReport.mockResolvedValue({ closedCount: 1 });
        const user = userEvent.setup();
        render(<ModerationTab db={db} userId="a1" />);

        const remove = await screen.findByRole('button', { name: 'Remove doppel' });
        await user.click(remove);
        const dialog = await screen.findByRole('dialog');
        await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(mocks.moderateReport).not.toHaveBeenCalled();

        await user.click(remove);
        const dialog2 = await screen.findByRole('dialog');
        await user.click(within(dialog2).getByRole('button', { name: 'Remove doppel' }));
        expect(mocks.moderateReport).toHaveBeenCalledWith({ fake: 'functions' }, { reportId: 'pair_p1_u2', action: 'remove' });
    });

    it('shows an error and keeps the report when the action fails', async () => {
        mocks.fetchOpenReports.mockResolvedValue([report({ targetType: 'comment', targetId: 'c1', id: 'comment_c1_u2' })]);
        mocks.moderateReport.mockRejectedValue(new Error('Only admins can moderate reports.'));
        const user = userEvent.setup();
        render(<ModerationTab db={db} userId="u1" />);

        await user.click(await screen.findByRole('button', { name: 'Dismiss' }));

        expect(await screen.findByText('Only admins can moderate reports.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Delete comment' })).toBeEnabled();
    });
});
