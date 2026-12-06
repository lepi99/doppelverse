import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
    signInWithEmailAndPassword: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(),
    signOut: vi.fn(),
}));

vi.mock('../firebaseConfig.js', () => ({ auth: { name: 'auth' } }));
vi.mock('firebase/auth', () => ({
    GoogleAuthProvider: vi.fn(function GoogleAuthProvider() {}),
    signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
    createUserWithEmailAndPassword: mocks.createUserWithEmailAndPassword,
    sendPasswordResetEmail: mocks.sendPasswordResetEmail,
    signInWithPopup: mocks.signInWithPopup,
    signInWithRedirect: mocks.signInWithRedirect,
    signOut: mocks.signOut,
}));

import Auth, { formatAuthError } from './Auth.jsx';

beforeEach(() => {
    vi.clearAllMocks();
});

describe('Auth', () => {
    it('maps Firebase error codes to friendly messages and ignores popup close', () => {
        expect(formatAuthError({ code: 'auth/invalid-credential' })).toMatch(/Incorrect email or password/);
        expect(formatAuthError({ code: 'auth/weak-password' })).toMatch(/stronger password/);
        expect(formatAuthError({ code: 'auth/popup-closed-by-user' })).toBe('');
    });

    it('supports sending a password reset email', async () => {
        mocks.sendPasswordResetEmail.mockResolvedValue();
        const user = userEvent.setup();
        render(<Auth user={null} />);

        await user.click(screen.getByRole('button', { name: 'Login' }));
        await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
        await user.type(screen.getByLabelText(/Email/), 'ada@example.com');
        await user.click(screen.getByRole('button', { name: 'Send Reset Link' }));

        expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith({ name: 'auth' }, 'ada@example.com');
        expect(await screen.findByText(/Password reset link sent/)).toBeInTheDocument();
    });

    it('falls back to signInWithRedirect when popups are blocked', async () => {
        mocks.signInWithPopup.mockRejectedValue(Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' }));
        mocks.signInWithRedirect.mockResolvedValue();
        const user = userEvent.setup();
        render(<Auth user={null} />);

        await user.click(screen.getByRole('button', { name: 'Login' }));
        await user.click(screen.getByRole('button', { name: /Sign in with Google/ }));

        expect(mocks.signInWithPopup).toHaveBeenCalledTimes(1);
        expect(mocks.signInWithRedirect).toHaveBeenCalledTimes(1);
    });
});
