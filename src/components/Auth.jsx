import React, { useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth } from '../firebaseConfig.js';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

const AUTH_ERROR_MESSAGES = {
  'auth/email-already-in-use': 'This email address is already registered. Try logging in instead.',
  'auth/invalid-credential': 'Incorrect email or password. Please try again.',
  'auth/user-not-found': 'No account found with that email address.',
  'auth/wrong-password': 'Incorrect password. Try again or reset your password.',
  'auth/weak-password': 'Please choose a stronger password (at least 6 characters).',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/cancelled-popup-request': 'Sign-in was interrupted. Please try again.',
};

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
]);

export function formatAuthError(err) {
  if (!err) return 'Authentication failed. Please try again.';
  if (err.code === 'auth/popup-closed-by-user') return '';
  return AUTH_ERROR_MESSAGES[err.code] || err.message || 'Authentication failed. Please try again.';
}

const Auth = ({ user, authError = '' }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'reset'
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen] = useState(false);

  React.useEffect(() => {
    if (authError) {
      setError(authError);
      setOpen(true);
    }
  }, [authError]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice('Password reset link sent. Check your inbox (and spam folder).');
      } else if (mode === 'login') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        setOpen(false);
      } else {
        await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        setOpen(false);
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setSubmitting(true);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      setOpen(false);
    } catch (err) {
      if (POPUP_FALLBACK_CODES.has(err?.code)) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectError) {
          setError(formatAuthError(redirectError));
        }
      } else {
        setError(formatAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      setError(formatAuthError(err));
    }
  };

  if (user) {
    return (
      <Box display="flex" alignItems="center" gap={2}>
        <Avatar
          sx={{ width: 32, height: 32, bgcolor: 'primary.main' }}
          src={user.photoURL || undefined}
        >
          {user.email ? user.email[0].toUpperCase() : '?'}
        </Avatar>
        <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
          {user.displayName || user.email}
        </Typography>
        <Button variant="outlined" size="small" onClick={handleLogout}>
          Logout
        </Button>
      </Box>
    );
  }

  const dialogTitle = mode === 'reset'
    ? 'Reset Password'
    : mode === 'login'
      ? 'Welcome Back'
      : 'Create an Account';

  const dialogSubtitle = mode === 'reset'
    ? 'Enter your email and we will send you a reset link.'
    : mode === 'login'
      ? 'Sign in to suggest and vote on doppels.'
      : 'Join the Doppelverse community.';

  const submitLabel = submitting
    ? (mode === 'reset' ? 'Sending…' : mode === 'login' ? 'Signing in…' : 'Creating account…')
    : (mode === 'reset' ? 'Send Reset Link' : mode === 'login' ? 'Login' : 'Sign Up');

  return (
    <>
      <Button
        variant="contained"
        onClick={() => {
          setError('');
          setNotice('');
          setMode('login');
          setOpen(true);
        }}
        sx={{ borderRadius: 2, px: 3 }}
      >
        Login
      </Button>
      <Dialog open={open} onClose={() => !submitting && setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
          <Box>
            <Typography variant="h6" fontWeight="bold">{dialogTitle}</Typography>
            <Typography variant="body2" color="text.secondary">{dialogSubtitle}</Typography>
          </Box>
          <IconButton aria-label="Close login" onClick={() => setOpen(false)} disabled={submitting}>×</IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Box component="form" onSubmit={handleAuth}>
              <Stack spacing={2}>
                <TextField
                  type="email"
                  label="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  fullWidth
                  autoFocus
                  disabled={submitting}
                />
                {mode !== 'reset' && (
                  <TextField
                    type="password"
                    label="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    fullWidth
                    disabled={submitting}
                  />
                )}
                <Button type="submit" variant="contained" size="large" fullWidth disabled={submitting}>
                  {submitLabel}
                </Button>
                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                  <Link
                    component="button"
                    type="button"
                    variant="body2"
                    onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                    disabled={submitting}
                  >
                    {mode === 'login' ? 'Need an account? Sign up' : 'Back to Login'}
                  </Link>
                  {mode === 'login' && (
                    <Link
                      component="button"
                      type="button"
                      variant="body2"
                      onClick={() => switchMode('reset')}
                      disabled={submitting}
                    >
                      Forgot password?
                    </Link>
                  )}
                </Stack>
              </Stack>
            </Box>
            {mode !== 'reset' && (
              <>
                <Divider>OR</Divider>
                <Button
                  onClick={handleGoogleSignIn}
                  variant="outlined"
                  disabled={submitting}
                  startIcon={
                    <img
                      src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                      alt="Google"
                      style={{ width: 18, height: 18 }}
                    />
                  }
                  fullWidth
                >
                  {submitting ? 'Please wait…' : 'Sign in with Google'}
                </Button>
              </>
            )}
            {notice && <Alert severity="success">{notice}</Alert>}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default Auth;
