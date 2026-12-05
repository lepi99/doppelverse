import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    setDoc: vi.fn(),
    getDocs: vi.fn(),
    callable: vi.fn(),
    httpsCallable: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
    collection: vi.fn((_db, path) => ({ type: 'collection', path })),
    doc: vi.fn((ref, id) => ({ path: `${ref.path}/${id}` })),
    where: vi.fn((field, op, value) => ({ field, op, value })),
    orderBy: vi.fn((field, dir) => ({ field, dir })),
    limit: vi.fn((n) => ({ n })),
    query: vi.fn((ref, ...constraints) => ({ ref, constraints })),
    serverTimestamp: vi.fn(() => 'SERVER_TIME'),
    setDoc: mocks.setDoc,
    getDocs: mocks.getDocs,
}));
vi.mock('firebase/functions', () => ({ httpsCallable: mocks.httpsCallable }));

import { query } from 'firebase/firestore';
import { fetchOpenReports, moderateReport, reasonLabel, reportDocumentId, submitReport } from './reports.js';

const db = { name: 'db' };

beforeEach(() => {
    vi.clearAllMocks();
    mocks.httpsCallable.mockImplementation(() => mocks.callable);
});

describe('submitReport', () => {
    it('writes an open report under a deterministic id with audit fields', async () => {
        const id = await submitReport(db, 'u1', {
            targetType: 'comment', targetId: 'c1', pairId: 'p1', label: '  rude \n comment  ', reason: 'harassment', details: ' bad ',
        });

        expect(id).toBe('comment_c1_u1');
        expect(mocks.setDoc).toHaveBeenCalledWith({ path: 'reports/comment_c1_u1' }, {
            id: 'comment_c1_u1',
            targetType: 'comment',
            targetId: 'c1',
            pairId: 'p1',
            targetLabel: 'rude comment',
            reason: 'harassment',
            details: 'bad',
            status: 'open',
            createdBy: 'u1',
            updatedBy: 'u1',
            createdAt: 'SERVER_TIME',
            updatedAt: 'SERVER_TIME',
        });
    });

    it('defaults the pair to the target for pair reports and trims long text', async () => {
        await submitReport(db, 'u1', { targetType: 'pair', targetId: 'p1', label: 'x'.repeat(400), reason: 'spam', details: 'y'.repeat(2000) });
        const data = mocks.setDoc.mock.calls[0][1];
        expect(data.pairId).toBe('p1');
        expect(data.targetLabel).toHaveLength(300);
        expect(data.details).toHaveLength(1000);
    });

    it('refuses signed-out users, unknown targets and unknown reasons', async () => {
        await expect(submitReport(db, null, { targetType: 'pair', targetId: 'p1', reason: 'spam' })).rejects.toThrow('Sign in');
        await expect(submitReport(db, 'u1', { targetType: 'photo', targetId: 'p1', reason: 'spam' })).rejects.toThrow('Nothing to report');
        await expect(submitReport(db, 'u1', { targetType: 'pair', targetId: 'p1', reason: 'nope' })).rejects.toThrow('Choose a reason');
        expect(mocks.setDoc).not.toHaveBeenCalled();
    });
});

describe('fetchOpenReports', () => {
    it('reads the newest open reports with ids', async () => {
        mocks.getDocs.mockResolvedValue({ docs: [{ id: 'r1', data: () => ({ reason: 'spam' }) }] });
        const reports = await fetchOpenReports(db, 10);

        expect(reports).toEqual([{ id: 'r1', reason: 'spam' }]);
        expect(query.mock.calls[0].slice(1)).toEqual([
            { field: 'status', op: '==', value: 'open' },
            { field: 'createdAt', dir: 'desc' },
            { n: 10 },
        ]);
    });
});

describe('moderateReport', () => {
    it('calls the moderateReport function', async () => {
        mocks.callable.mockResolvedValue({ data: { closedCount: 2 } });
        const result = await moderateReport({ fake: 'functions' }, { reportId: 'r1', action: 'remove' });

        expect(mocks.httpsCallable).toHaveBeenCalledWith({ fake: 'functions' }, 'moderateReport');
        expect(mocks.callable).toHaveBeenCalledWith({ reportId: 'r1', action: 'remove', note: '' });
        expect(result).toEqual({ closedCount: 2 });
    });
});

describe('helpers', () => {
    it('builds ids and labels', () => {
        expect(reportDocumentId('pair', 'p1', 'u1')).toBe('pair_p1_u1');
        expect(reasonLabel('spam')).toBe('Spam or misleading');
        expect(reasonLabel('unknown')).toBe('unknown');
    });
});
