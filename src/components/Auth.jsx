import React, { useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { auth } from '../firebaseConfig';
import { Box, TextField, Button, Typography, Alert, Link, Divider, Stack, Avatar, Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';

const Auth = ({ user, authError = '' }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [open, setOpen] = useState(false);

  React.useEffect(() => {
    if (authError) {
      setError(authError);
      setOpen(true);
    }
  }, [authError]);

  const handleAuth = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await (isLogin
        ? signInWithEmailAndPassword(auth, email, password)
        : createUserWithEmailAndPassword(auth, email, password));
    } catch (err) {
      if (err.code === 'auth/email-already-in-use') {
        setError('This email address is already in use. Please try logging in.');
      } else {
        setError(err.message);
      }
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      setError(err.message);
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

  return (
    <>
      <Button variant="contained" onClick={() => { setError(''); setOpen(true); }} sx={{ borderRadius: 2, px: 3 }}>
        Login
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
          <Box>
            <Typography variant="h6" fontWeight="bold">{isLogin ? 'Welcome Back' : 'Create an Account'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {isLogin ? 'Sign in to suggest and vote on doppels.' : 'Join the Doppelverse community.'}
            </Typography>
          </Box>
          <IconButton aria-label="Close login" onClick={() => setOpen(false)}>×</IconButton>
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
                />
                <TextField
                  type="password"
                  label="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  fullWidth
                />
                <Button type="submit" variant="contained" size="large" fullWidth>
                  {isLogin ? 'Login' : 'Sign Up'}
                </Button>
                <Link
                  component="button"
                  type="button"
                  variant="body2"
                  onClick={() => setIsLogin(!isLogin)}
                  sx={{ alignSelf: 'center' }}
                >
                  {isLogin ? 'Need an account? Sign up' : 'Have an account? Login'}
                </Link>
              </Stack>
            </Box>
            <Divider>OR</Divider>
            <Button
              onClick={handleGoogleSignIn}
              variant="outlined"
              startIcon={
                <img
                  src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                  alt="Google"
                  style={{ width: 18, height: 18 }}
                />
              }
              fullWidth
            >
              Sign in with Google
            </Button>
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default Auth;