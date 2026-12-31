import React, { useEffect, useRef, useState } from 'react';
import {
  Alert, Box, Button, Chip, Divider, MenuItem, Stack, Switch, TextField,
  Typography, FormControlLabel, ToggleButton, ToggleButtonGroup, Tabs, Tab,
} from '@mui/material';
import { useApp } from '../context.jsx';
import { PageHeader, Section, Fields, validateFields, FormDialog } from '../components/common.jsx';
import { DAYS, TABLES } from '../lib/constants.js';
import { num } from '../lib/utils.js';
import {
  changePassword, getLockConfig, lockApp, signOut, syncNow,
} from '../lib/store.js';
import {
  savePin, removePin, biometricsAvailable, enableBiometrics, disableBiometrics,
} from '../lib/security.js';
import {
  exportJSON, exportCSV, exportSpreadsheet, exportTableCSV, parseBackup, restoreBackup,
} from '../lib/backup.js';
import { useThemeMode, setThemeMode, useInstallPrompt, installApp } from '../lib/preferences.js';
import { getCloudConfig } from '../lib/cloud.js';

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'INR', 'AED', 'SAR', 'PKR', 'BDT', 'ZAR', 'SGD', 'CHF', 'JPY', 'MXN', 'BRL', 'NGN', 'KES'];

export default function Settings() {
  const app = useApp();
  const { data, settings, user, run, notify, confirm } = app;
  const [values, setValues] = useState(() => structuredClone(settings));
  const [errors, setErrors] = useState({});
  const [tab, setTab] = useState(0);
  const [pinOpen, setPinOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [pin, setPin] = useState({ pin: '', confirm: '' });
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [biometric, setBiometric] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const [csvTable, setCsvTable] = useState('clients');
  const [restore, setRestore] = useState(null);
  const [restoreMode, setRestoreMode] = useState('replace');
  const fileRef = useRef(null);
  const mode = useThemeMode();
  const canInstall = useInstallPrompt();
  const lock = getLockConfig();

  useEffect(() => { biometricsAvailable().then(setBiometric); }, []);

  // Keep the form in sync when settings change elsewhere.
  const settingsJSON = JSON.stringify(settings);
  useEffect(() => { setValues(JSON.parse(settingsJSON)); }, [settingsJSON]);

  const fields = [
    { name: 'businessName', label: 'Business name', required: true },
    { name: 'ownerName', label: 'Owner name' },
    { name: 'email', label: 'Business email', type: 'email' },
    { name: 'phone', label: 'Business phone', type: 'tel' },
    { name: 'address', label: 'Business address', full: true },
    { name: 'website', label: 'Website' },
    { name: 'taxId', label: 'Tax / business registration number' },
    { name: 'receiptFooter', label: 'Receipt message', type: 'multiline' },
  ];

  const invoiceFields = [
    { name: 'taxRate', label: 'Tax rate (%)', type: 'number', min: 0, max: 100, step: '0.001', helper: 'Added to new invoices. Use 0 if you do not charge tax.' },
    { name: 'taxLabel', label: 'Tax name', placeholder: 'Sales tax' },
    { name: 'invoiceDueDays', label: 'Payment due after (days)', type: 'number', min: 0, max: 365, step: '1' },
    { name: 'invoiceAutoCreate', label: 'Create an invoice for every completed service', type: 'switch' },
    { name: 'invoiceNotes', label: 'Default invoice notes', type: 'multiline', placeholder: 'For example, your Zelle or Venmo details' },
    { name: 'logo', label: 'Logo', type: 'image' },
  ];

  const save = async () => {
    const errs = validateFields([...fields, ...invoiceFields], values);
    setErrors(errs);
    if (Object.keys(errs).length) {
      notify('Please correct the highlighted fields.', 'error');
      return;
    }
    for (let i = 0; i < 7; i++) {
      const h = values.workingHours[i];
      if (h.open && (!h.start || !h.end || h.start >= h.end)) {
        notify(`Check working hours for ${DAYS[i]}: closing time must be after opening time.`, 'error');
        return;
      }
    }
    await run((tx) => tx.put('settings', { ...values, id: 'settings' }), { message: 'Settings saved' });
  };

  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }));

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      notify('This browser does not support notifications. In-app reminders will still appear.', 'info');
      return;
    }
    const result = await Notification.requestPermission();
    setNotificationPermission(result);
    if (result === 'granted') notify('Notifications enabled');
  };

  const readRestore = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error('This backup file is too large.');
      const parsed = parseBackup(await file.text(), file.name);
      setRestoreMode('replace');
      setRestore({ data: parsed, name: file.name });
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const doSignOut = async () => {
    if (app.pending > 0) {
      const ok = await confirm({
        title: 'Sign out with unsynced changes?',
        message: `${app.pending} change(s) have not synced yet. They remain on this device and will sync when you sign in again.`,
        confirmText: 'Sign out',
      });
      if (!ok) return;
    }
    await signOut();
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Make Sané Beauty work the way you do." />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2.5 }}>
        <Tab label="Business & preferences" />
        <Tab label="Security" />
        <Tab label="Data & backup" />
      </Tabs>

      {tab === 0 && (
        <Stack spacing={2.5}>
          <Section title="Business details">
            <Fields fields={fields} values={values} onChange={setValues} errors={errors} />
          </Section>

          <Section title="Invoices and tax" subtitle="Your logo and business details appear on every invoice.">
            <Fields fields={invoiceFields} values={values} onChange={setValues} errors={errors} />
          </Section>

          <Section title="Regional preferences">
            <Fields
              columns={3}
              values={values}
              onChange={setValues}
              fields={[
                { name: 'currency', label: 'Currency', type: 'select', required: true, options: CURRENCIES },
                {
                  name: 'dateFormat', label: 'Date format', type: 'select', required: true,
                  options: [
                    { value: 'MMM D, YYYY', label: 'Dec 27, 2026' },
                    { value: 'MM/DD/YYYY', label: '12/27/2026' },
                    { value: 'DD/MM/YYYY', label: '27/12/2026' },
                    { value: 'YYYY-MM-DD', label: '2026-12-27' },
                    { value: 'DD.MM.YYYY', label: '27.12.2026' },
                  ],
                },
                {
                  name: 'timeFormat', label: 'Time format', type: 'select', required: true,
                  options: [{ value: '12', label: '12-hour (AM/PM)' }, { value: '24', label: '24-hour' }],
                },
              ]}
            />
            <Divider sx={{ my: 2.5 }} />
            <Typography fontWeight={600} sx={{ mb: 1 }}>Appearance</Typography>
            <ToggleButtonGroup exclusive value={mode} onChange={(_, v) => v && setThemeMode(v)} size="small">
              <ToggleButton value="light" sx={{ px: 3 }}>Light</ToggleButton>
              <ToggleButton value="dark" sx={{ px: 3 }}>Dark</ToggleButton>
            </ToggleButtonGroup>
          </Section>

          <Section title="Working hours">
            <Stack spacing={1.25}>
              {[1, 2, 3, 4, 5, 6, 0].map((i) => {
                const h = values.workingHours[i];
                const update = (patch) => setValues((v) => ({
                  ...v, workingHours: { ...v.workingHours, [i]: { ...v.workingHours[i], ...patch } },
                }));
                return (
                  <Box key={i} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: '180px 1fr 1fr' }, gap: 1, alignItems: 'center' }}>
                    <FormControlLabel
                      sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, m: 0 }}
                      control={<Switch checked={Boolean(h.open)} onChange={(e) => update({ open: e.target.checked })} />}
                      label={DAYS[i]}
                    />
                    <TextField type="time" label="Opens" value={h.start} disabled={!h.open} onChange={(e) => update({ start: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
                    <TextField type="time" label="Closes" value={h.end} disabled={!h.open} onChange={(e) => update({ end: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
                  </Box>
                );
              })}
            </Stack>
          </Section>

          <Section title="Appointment reminders">
            <Stack spacing={2}>
              <FormControlLabel
                control={<Switch checked={Boolean(values.remindersEnabled)} onChange={(e) => set('remindersEnabled', e.target.checked)} />}
                label="Remind me before appointments"
              />
              <TextField
                select label="Reminder time" value={values.reminderMinutes}
                onChange={(e) => set('reminderMinutes', num(e.target.value))}
                disabled={!values.remindersEnabled} sx={{ maxWidth: 300 }}
              >
                {[5, 10, 15, 30, 60, 120, 1440].map((m) => (
                  <MenuItem key={m} value={m}>{m < 60 ? `${m} minutes before` : m === 1440 ? '1 day before' : `${m / 60} hour${m === 60 ? '' : 's'} before`}</MenuItem>
                ))}
              </TextField>
              <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                <Button variant="outlined" onClick={enableNotifications} disabled={notificationPermission === 'granted'}>
                  {notificationPermission === 'granted' ? 'Device notifications enabled' : 'Enable device notifications'}
                </Button>
                <Typography variant="caption" color="text.secondary">
                  Reminders appear while the app is open. On iPhone, install the app to your Home Screen to enable notifications.
                </Typography>
              </Stack>
            </Stack>
          </Section>

          <Box sx={{ position: 'sticky', bottom: { xs: 80, md: 16 }, display: 'flex', justifyContent: 'flex-end', pr: '76px', zIndex: 2 }}>
            <Button variant="contained" size="large" onClick={save} sx={{ boxShadow: 3 }}>Save settings</Button>
          </Box>
        </Stack>
      )}

      {tab === 1 && (
        <Stack spacing={2.5}>
          <Section title="Account">
            <Stack spacing={2}>
              <Box>
                <Typography fontWeight={600}>{user.name}</Typography>
                <Typography variant="body2" color="text.secondary">{user.email}</Typography>
                <Chip size="small" sx={{ mt: 1 }} label={user.mode === 'cloud' ? 'Cloud account' : 'Account on this device'} />
              </Box>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Button variant="outlined" onClick={() => { setPasswords({ current: '', next: '', confirm: '' }); setPasswordOpen(true); }}>Change password</Button>
                <Button color="inherit" variant="outlined" onClick={doSignOut}>Sign out</Button>
              </Stack>
            </Stack>
          </Section>

          <Section title="Quick unlock" subtitle="Protect your salon information on this device.">
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
                <Box>
                  <Typography fontWeight={600}>4-digit PIN</Typography>
                  <Typography variant="body2" color="text.secondary">{lock.pinHash ? 'PIN unlock is enabled.' : 'Use a PIN to quickly unlock the app.'}</Typography>
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" onClick={() => { setPin({ pin: '', confirm: '' }); setPinOpen(true); }}>{lock.pinHash ? 'Change' : 'Set PIN'}</Button>
                  {lock.pinHash && <Button color="error" onClick={async () => {
                    if (await confirm({ title: 'Remove PIN?', message: 'You will no longer be able to unlock with this PIN.', confirmText: 'Remove', danger: true })) {
                      removePin(); notify('PIN removed');
                    }
                  }}>Remove</Button>}
                </Stack>
              </Stack>
              <Divider />
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
                <Box>
                  <Typography fontWeight={600}>Face ID / biometrics</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {lock.credentialId ? 'Biometric unlock is enabled.' : biometric ? 'Use your device’s Face ID, fingerprint, or other biometric verification.' : 'Biometric unlock requires a supported device and HTTPS or localhost.'}
                  </Typography>
                </Box>
                <Switch
                  checked={Boolean(lock.credentialId)}
                  disabled={!biometric && !lock.credentialId}
                  slotProps={{ input: { 'aria-label': 'Enable biometric unlock' } }}
                  onChange={async (e) => {
                    try {
                      if (e.target.checked) {
                        await enableBiometrics();
                        notify('Biometric unlock enabled');
                      } else {
                        disableBiometrics();
                        notify('Biometric unlock disabled');
                      }
                    } catch (error) {
                      notify(error.name === 'NotAllowedError' ? 'Biometric setup was cancelled.' : error.message, 'error');
                    }
                  }}
                />
              </Stack>
              <Divider />
              <TextField
                select label="Lock automatically after inactivity"
                value={settings.autoLockMinutes}
                sx={{ maxWidth: 320 }}
                onChange={(e) => run((tx) => tx.put('settings', { ...settings, autoLockMinutes: Number(e.target.value), id: 'settings' }), { message: 'Auto-lock updated' })}
              >
                <MenuItem value={1}>1 minute</MenuItem>
                <MenuItem value={5}>5 minutes</MenuItem>
                <MenuItem value={15}>15 minutes</MenuItem>
                <MenuItem value={30}>30 minutes</MenuItem>
                <MenuItem value={0}>Only when reopening the app</MenuItem>
              </TextField>
              {(lock.pinHash || lock.credentialId) && <Box><Button variant="contained" onClick={lockApp}>Lock app now</Button></Box>}
            </Stack>
          </Section>
        </Stack>
      )}

      {tab === 2 && (
        <Stack spacing={2.5}>
          <Section title="Synchronization">
            {user.mode === 'cloud' ? (
              <Stack spacing={1.5}>
                <Typography variant="body2">Connected to {getCloudConfig()?.url}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {app.pending ? `${app.pending} change(s) waiting to sync.` : 'All changes are saved.'}
                  {app.lastSynced ? ` Last synced ${new Date(app.lastSynced).toLocaleTimeString()}.` : ''}
                </Typography>
                {app.syncError && <Alert severity="error">{app.syncError}</Alert>}
                <Box><Button variant="outlined" onClick={syncNow}>Sync now</Button></Box>
              </Stack>
            ) : (
              <Alert severity="info">
                Your data is stored on this device. To sync across devices, download a JSON backup, sign out,
                create a cloud account, and restore the backup there.
              </Alert>
            )}
          </Section>

          <Section title="Back up your data" subtitle="Download a copy of all your salon information, including photos.">
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Button variant="contained" onClick={() => exportJSON(data)}>Download JSON backup</Button>
              <Button variant="outlined" onClick={() => exportCSV(data)}>Download full CSV backup</Button>
              <Button variant="outlined" onClick={async () => {
                try { await exportSpreadsheet(data); } catch (e) { notify(e.message, 'error'); }
              }}>Download Excel workbook</Button>
            </Stack>
            <Divider sx={{ my: 2.5 }} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField select label="Export a single collection as CSV" value={csvTable} onChange={(e) => setCsvTable(e.target.value)} sx={{ maxWidth: { sm: 320 } }}>
                {TABLES.map((t) => <MenuItem key={t} value={t}>{t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}</MenuItem>)}
              </TextField>
              <Button variant="outlined" onClick={() => exportTableCSV(data, csvTable)}>Export CSV</Button>
            </Stack>
          </Section>

          <Section title="Restore data" subtitle="Restore a full JSON or CSV backup created by Sané Beauty.">
            <input ref={fileRef} type="file" hidden accept=".json,.csv,application/json,text/csv" onChange={readRestore} />
            <Button variant="outlined" onClick={() => fileRef.current?.click()}>Choose backup file</Button>
          </Section>

          <Section title="Install the app">
            {canInstall ? (
              <Button variant="contained" onClick={installApp}>Install Sané Beauty</Button>
            ) : (
              <Typography variant="body2" color="text.secondary">
                On iPhone or iPad, open this app in Safari and choose Share → Add to Home Screen.
                On Android, use your browser menu and choose Install app or Add to Home screen.
                On a laptop, use the install option in your browser’s address bar or menu.
              </Typography>
            )}
          </Section>
        </Stack>
      )}

      {pinOpen && (
        <FormDialog title="Set a 4-digit PIN" onClose={() => setPinOpen(false)} maxWidth="xs" onSubmit={async () => {
          if (!/^\d{4}$/.test(pin.pin)) throw new Error('Enter a PIN containing exactly 4 digits.');
          if (pin.pin !== pin.confirm) throw new Error('The PINs do not match.');
          await savePin(pin.pin);
          setPinOpen(false);
          notify('PIN saved');
        }}>
          <Stack spacing={2}>
            <TextField label="PIN" type="password" autoFocus value={pin.pin} onChange={(e) => setPin({ ...pin, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }} />
            <TextField label="Confirm PIN" type="password" value={pin.confirm} onChange={(e) => setPin({ ...pin, confirm: e.target.value.replace(/\D/g, '').slice(0, 4) })} slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }} />
          </Stack>
        </FormDialog>
      )}

      {passwordOpen && (
        <FormDialog title="Change password" onClose={() => setPasswordOpen(false)} maxWidth="xs" onSubmit={async () => {
          if (passwords.next !== passwords.confirm) throw new Error('The new passwords do not match.');
          await changePassword(passwords.current, passwords.next);
          setPasswordOpen(false);
          notify('Password changed');
        }}>
          <Stack spacing={2}>
            <TextField label="Current password" type="password" autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} />
            <TextField label="New password" type="password" autoComplete="new-password" helperText="At least 8 characters, with a letter and a number." value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} />
            <TextField label="Confirm new password" type="password" autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
          </Stack>
        </FormDialog>
      )}

      {restore && (
        <FormDialog title="Restore backup" submitLabel="Restore" onClose={() => setRestore(null)} maxWidth="xs" onSubmit={async () => {
          const ok = await confirm({
            title: 'Restore this backup?',
            message: restoreMode === 'replace'
              ? 'All current salon data will be replaced with the contents of this backup.'
              : 'Records from this backup will be added. Existing records with the same IDs will be overwritten.',
            confirmText: 'Restore',
            danger: restoreMode === 'replace',
          });
          if (!ok) return;
          await run((tx) => restoreBackup(tx, restore.data, restoreMode), {
            message: 'Backup restored', undo: true, throwError: true,
          });
          setRestore(null);
        }}>
          <Stack spacing={2}>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}><strong>{restore.name}</strong></Typography>
            <Typography variant="body2" color="text.secondary">
              {restore.data.clients.length} clients · {restore.data.appointments.length} appointments · {restore.data.service_records.length} service records · {restore.data.products.length} products
            </Typography>
            <TextField select label="Restore method" value={restoreMode} onChange={(e) => setRestoreMode(e.target.value)}>
              <MenuItem value="replace">Replace all current data</MenuItem>
              <MenuItem value="merge">Merge with current data</MenuItem>
            </TextField>
          </Stack>
        </FormDialog>
      )}
    </>
  );
}
