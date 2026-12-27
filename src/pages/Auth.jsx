import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, IconButton,
  InputAdornment, Link, Stack, Tab, Tabs, TextField, Typography, Dialog,
  DialogTitle, DialogContent, DialogActions, ToggleButton, ToggleButtonGroup,
} from '@mui/material';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import CloudOutlined from '@mui/icons-material/CloudOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import Fingerprint from '@mui/icons-material/Fingerprint';
import { Logo } from '../components/common.jsx';
import {
  signIn, signUp, signOut, resetPassword, getLockConfig, unlockApp, verifyPassword,
} from '../lib/store.js';
import { getCloudConfig, setCloudConfig } from '../lib/cloud.js';
import { verifyPin, verifyBiometrics, pinBlocked, clearPinAttempts } from '../lib/security.js';
import { getAccounts } from '../lib/storage.js';
import { validEmail } from '../lib/utils.js';

export function CloudConfigDialog({ onClose, onSaved }) {
  const current = getCloudConfig();
  const [url, setUrl] = useState(current?.url || '');
  const [key, setKey] = useState(current?.anonKey || '');
  const [error, setError] = useState('');
  const save = () => {
    try {
      if (!url.trim() || !key.trim()) throw new Error('Enter both the project URL and the public key.');
      setCloudConfig({ url, anonKey: key });
      onSaved?.();
      onClose();
    } catch (e) { setError(e.message); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Connect cloud database</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Create a Supabase project and run the included <code>supabase/schema.sql</code> file in its SQL Editor.
            Then enter the project URL and publishable (anon) key from your Supabase API settings.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Supabase project URL" placeholder="https://your-project.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} />
          <TextField label="Publishable or anon key" value={key} onChange={(e) => setKey(e.target.value)} />
          <Typography variant="caption" color="text.secondary">
            Use only the public key. Never enter a secret or service role key.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button color="inherit" onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save}>Save connection</Button>
      </DialogActions>
    </Dialog>
  );
}

function AuthBackground({ children, split = false }) {
  if (split) {
    return (
      <Box sx={{
        minHeight: '100dvh', display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' },
        bgcolor: 'background.default',
      }}>
        <Box sx={{
          display: { xs: 'none', md: 'flex' }, flexDirection: 'column', justifyContent: 'space-between',
          position: 'relative', overflow: 'hidden', p: { md: 5, lg: 7 },
          background: 'linear-gradient(150deg, #392A25 0%, #52382F 55%, #795342 100%)',
          color: '#FFF8F1',
        }}>
          <Box aria-hidden="true" sx={{
            position: 'absolute', width: 520, height: 520, borderRadius: '50%',
            border: '1px solid rgba(239,207,181,.18)', right: -180, top: '18%',
            boxShadow: '0 0 0 60px rgba(239,207,181,.04), 0 0 0 120px rgba(239,207,181,.03)',
          }} />
          <Box sx={{ position: 'relative' }}><Logo size="large" /></Box>
          <Box sx={{ position: 'relative', my: 6, maxWidth: 480 }}>
            <Typography variant="overline" sx={{ color: '#E8C6AC', letterSpacing: '.18em' }}>Your salon, beautifully organized</Typography>
            <Typography component="p" sx={{ fontFamily: '"Playfair Display", serif', fontSize: { md: 42, lg: 54 }, lineHeight: 1.12, mt: 2, mb: 2.5 }}>
              More time for the art of beauty.
            </Typography>
            <Typography sx={{ color: '#E8D9CF', fontSize: 16, lineHeight: 1.7 }}>
              Manage your clients, appointments, products, and finances in one place, on your phone, tablet, or laptop.
            </Typography>
          </Box>
          <Stack direction="row" spacing={3} sx={{ position: 'relative', color: '#E8D9CF' }}>
            {['Clients', 'Calendar', 'Inventory', 'Finances'].map((item) => (
              <Typography key={item} variant="body2" sx={{ borderTop: '1px solid rgba(239,207,181,.35)', pt: 1.5, flex: 1 }}>{item}</Typography>
            ))}
          </Stack>
        </Box>
        <Box sx={{ display: 'grid', placeItems: 'center', p: { xs: 2, sm: 4 }, minWidth: 0 }}>
          {children}
        </Box>
      </Box>
    );
  }
  return (
    <Box sx={{
      minHeight: '100dvh', display: 'grid', placeItems: 'center', p: { xs: 2, sm: 4 },
      background: (theme) => theme.palette.mode === 'dark'
        ? 'radial-gradient(circle at 15% 10%, #49332e 0%, transparent 45%), radial-gradient(circle at 90% 90%, #3d3025 0%, transparent 45%), #1D1817'
        : 'radial-gradient(circle at 10% 10%, #F5DDD5 0%, transparent 45%), radial-gradient(circle at 90% 90%, #EBDDCA 0%, transparent 45%), #FCF8F3',
    }}>
      {children}
    </Box>
  );
}

export default function Auth() {
  const [tab, setTab] = useState(0);
  const [configured, setConfigured] = useState(Boolean(getCloudConfig()));
  const [mode, setMode] = useState('cloud');
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cloudOpen, setCloudOpen] = useState(false);
  // Device accounts can no longer be created here. Existing ones can still sign in.
  const [hasLocal, setHasLocal] = useState(false);
  useEffect(() => { getAccounts().then((a) => setHasLocal(a.length > 0)).catch(() => {}); }, []);
  const set = (name) => (e) => setValues((v) => ({ ...v, [name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setInfo('');
    try {
      if (!validEmail(values.email)) throw new Error('Enter a valid email address.');
      if (!values.password) throw new Error('Enter your password.');
      if (tab === 1) {
        if (!values.name.trim()) throw new Error('Enter your name.');
        if (values.password !== values.confirm) throw new Error('The passwords do not match.');
      }
      setBusy(true);
      if (tab === 0) await signIn({ ...values, mode });
      else {
        const result = await signUp({ ...values, mode });
        if (result?.needsConfirmation) {
          setInfo('Account created. Check your email to confirm your address, then sign in.');
          setTab(0);
        }
      }
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError(''); setInfo('');
    try {
      await resetPassword(values.email);
      setInfo('If an account exists for this email, a password reset link has been sent.');
    } catch (e) { setError(e.message); }
  };

  return (
    <AuthBackground split>
      <Box sx={{ width: '100%', maxWidth: 450, animation: 'fadeUp .4s ease' }}>
        <Stack alignItems="center" sx={{ mb: 3, display: { xs: 'flex', md: 'none' } }}>
          <Logo size="large" subtitle />
        </Stack>
        <Card sx={{ p: { xs: 2.5, sm: 4 } }}>
          <Typography variant="h5" sx={{ mb: 0.5 }}>{tab === 0 ? 'Welcome back' : 'Create your salon account'}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {tab === 0 ? 'Private access. Sign in with your approved email.' : 'Only approved email addresses can create an account.'}
          </Typography>
          <Tabs value={tab} onChange={(_, v) => { setTab(v); if (v === 1) setMode('cloud'); setError(''); setInfo(''); }} variant="fullWidth" sx={{ mb: 2.5 }}>
            <Tab label="Sign in" />
            <Tab label="Create account" />
          </Tabs>

          {hasLocal && tab === 0 && <ToggleButtonGroup
            exclusive fullWidth size="small" value={mode}
            onChange={(_, v) => { if (v) { setMode(v); setError(''); } }}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="cloud">Cloud account</ToggleButton>
            <ToggleButton value="local">On this device</ToggleButton>
          </ToggleButtonGroup>}

          {mode === 'cloud' && !configured && (
            <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" sx={{ whiteSpace: 'nowrap' }} onClick={() => setCloudOpen(true)}>Set up</Button>}>
              Connect Supabase to sync across devices.
            </Alert>
          )}
          {mode === 'local' && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 2, mt: 0 }}>
              Device accounts store your salon data in this browser and work offline.
            </Typography>
          )}

          <Stack component="form" spacing={2} onSubmit={submit} noValidate>
            {error && <Alert severity="error">{error}</Alert>}
            {info && <Alert severity="success">{info}</Alert>}
            {tab === 1 && <TextField label="Your name" autoComplete="name" value={values.name} onChange={set('name')} required />}
            <TextField label="Email address" type="email" autoComplete="email" value={values.email} onChange={set('email')} required />
            <TextField
              label="Password" type={show ? 'text' : 'password'}
              autoComplete={tab === 0 ? 'current-password' : 'new-password'}
              value={values.password} onChange={set('password')} required
              helperText={tab === 1 ? 'At least 8 characters, with a letter and a number.' : ''}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton aria-label={show ? 'Hide password' : 'Show password'} edge="end" onClick={() => setShow(!show)}>
                        {show ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            {tab === 1 && (
              <TextField label="Confirm password" type={show ? 'text' : 'password'} autoComplete="new-password" value={values.confirm} onChange={set('confirm')} required />
            )}
            {tab === 0 && mode === 'cloud' && configured && (
              <Box sx={{ textAlign: 'right', mt: '4px !important' }}>
                <Link component="button" type="button" variant="body2" onClick={forgot}>Forgot password?</Link>
              </Box>
            )}
            <Button type="submit" variant="contained" size="large" disabled={busy || (mode === 'cloud' && !configured)}>
              {busy ? 'Please wait…' : tab === 0 ? 'Sign in' : 'Create account'}
            </Button>
          </Stack>
          {!configured && <Button fullWidth color="inherit" startIcon={<CloudOutlined />} onClick={() => setCloudOpen(true)}>
            Connect cloud database
          </Button>}
        </Card>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ textAlign: 'center', mt: 3 }}>
          A little space for beauty, beautifully organized.
        </Typography>
      </Box>
      {cloudOpen && (
        <CloudConfigDialog
          onClose={() => setCloudOpen(false)}
          onSaved={() => { setConfigured(true); setMode('cloud'); }}
        />
      )}
    </AuthBackground>
  );
}

export function LockScreen({ user }) {
  const config = getLockConfig(user);
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(!config.pinHash || pinBlocked());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      if (usePassword) {
        if (await verifyPassword(password)) {
          clearPinAttempts();
          unlockApp();
        } else throw new Error('Password is incorrect.');
      } else {
        if (!/^\d{4}$/.test(pin)) throw new Error('Enter your 4-digit PIN.');
        if (await verifyPin(pin)) unlockApp();
        else {
          setPin('');
          if (pinBlocked()) {
            setUsePassword(true);
            throw new Error('Too many incorrect attempts. Enter your password to unlock.');
          }
          throw new Error('Incorrect PIN. Try again.');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  const biometric = async () => {
    setError('');
    try {
      if (await verifyBiometrics()) {
        clearPinAttempts();
        unlockApp();
      }
    } catch (e) {
      setError(e.name === 'NotAllowedError' ? 'Biometric unlock was cancelled.' : e.message);
    }
  };

  return (
    <AuthBackground>
      <Card sx={{ p: { xs: 3, sm: 4 }, width: '100%', maxWidth: 400 }}>
        <Stack alignItems="center" spacing={2} sx={{ mb: 3 }}>
          <Logo />
          <Box sx={{ width: 52, height: 52, borderRadius: '50%', bgcolor: 'soft.main', display: 'grid', placeItems: 'center', color: 'primary.main' }}>
            <LockOutlined />
          </Box>
          <Typography variant="h5">Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</Typography>
        </Stack>
        <Stack component="form" spacing={2} onSubmit={submit}>
          {error && <Alert severity="error">{error}</Alert>}
          {usePassword ? (
            <TextField label="Password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          ) : (
            <TextField
              label="4-digit PIN" type="password" autoComplete="off" autoFocus value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4, style: { textAlign: 'center', letterSpacing: '0.5em', fontSize: 24 } } }}
            />
          )}
          <Button type="submit" variant="contained" size="large" disabled={busy}>Unlock</Button>
          {config.credentialId && (
            <Button variant="outlined" startIcon={<Fingerprint />} onClick={biometric}>Unlock with Face ID or biometrics</Button>
          )}
          <Button color="inherit" onClick={() => { setUsePassword(!usePassword); setError(''); }} disabled={usePassword && (!config.pinHash || pinBlocked())}>
            {usePassword ? (config.pinHash && !pinBlocked() ? 'Use PIN' : '') : 'Use password'}
          </Button>
          <Button color="inherit" size="small" onClick={() => signOut()}>Sign out</Button>
        </Stack>
      </Card>
    </AuthBackground>
  );
}
