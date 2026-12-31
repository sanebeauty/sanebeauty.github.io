import React, { useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Radio, RadioGroup, Stack, Typography,
} from '@mui/material';
import { useApp } from '../../context.jsx';
import { FormDialog } from '../common.jsx';
import { openInvoiceFor } from '../../pages/Invoices.jsx';
import {
  appointmentRange, appointmentTitle, clientName, deleteAppointment,
} from '../../lib/domain.js';
import {
  addDays, addMonths, num, timeFromMinutes, toDate, ymd,
} from '../../lib/utils.js';

export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(toDate(value).getTime()) && ymd(toDate(value)) === value;
}
export const validTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const blank = (v) => v === '' || v === null || v === undefined;
export const linkedRecord = (data, id) => data.service_records.find((r) => r.appointmentId === id);

export function formatMinute(app, value) {
  if (value >= 1440) return app.settings.timeFormat === '24' ? '24:00' : '12:00 AM';
  return app.time(timeFromMinutes(value));
}

export function rangeLabel(app, a) {
  if (a.type === 'block' && a.allDay) return 'All day';
  const [start, end] = appointmentRange(a);
  return `${formatMinute(app, start)} – ${formatMinute(app, end)}`;
}

export function longDate(value, options = { weekday: 'long', month: 'long', day: 'numeric' }) {
  return toDate(value).toLocaleDateString('en-US', options);
}

export function entryName(data, a) {
  return a.type === 'block' ? (a.title || 'Blocked time') : clientName(data, a.clientId);
}

export function occurrenceDates(date, repeat) {
  if (!validDate(date)) return [];
  if (!repeat) return [date];
  const every = Number(repeat.every);
  const count = Number(repeat.count);
  if (!Number.isInteger(every) || every < 1 || !Number.isInteger(count) || count < 1 || count > 52) return [date];
  return Array.from({ length: count }, (_, i) => {
    if (i === 0) return date;
    return repeat.unit === 'months'
      ? addMonths(date, every * i)
      : addDays(date, every * i * (repeat.unit === 'days' ? 1 : 7));
  });
}

export function defaultStart(app, date) {
  const day = validDate(date) ? date : ymd(new Date());
  const hours = app.settings.workingHours[toDate(day).getDay()];
  return hours?.open && hours.start ? hours.start : '09:00';
}

export function ConflictList({ conflicts }) {
  const app = useApp();
  return (
    <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.25 }}>
      {conflicts.map((c) => (
        <li key={c.id}>
          <Typography variant="body2">
            {app.date(c.date)} · {rangeLabel(app, c)} · {entryName(app.data, c)}
            {c.type !== 'block' ? ` — ${appointmentTitle(app.data, c)}` : ''}
          </Typography>
        </li>
      ))}
    </Box>
  );
}

export function Missing({ title = 'Appointment', onClose }) {
  return (
    <FormDialog title={title} onClose={onClose} hideSubmit>
      <Alert severity="info">This {title.toLowerCase()} no longer exists.</Alert>
    </FormDialog>
  );
}

const orderKey = (a) => `${a.date} ${a.time || ''}`;

export function useDeleteAppointment(appointment, onDeleted) {
  const app = useApp();
  const [choosing, setChoosing] = useState(false);
  const [scope, setScope] = useState('single');

  const futureOf = (list, current) => list.filter((a) =>
    a.id === current.id ||
    (current.seriesId && a.seriesId === current.seriesId && orderKey(a) >= orderKey(current)));

  const perform = async (which) => {
    if (!appointment) return;
    const list = which === 'future' ? futureOf(app.data.appointments, appointment) : [appointment];
    const ids = list.map((a) => a.id);
    const deposits = list.filter((a) => num(a.deposit) > 0 && !linkedRecord(app.data, a.id)).length;
    const records = list.filter((a) => linkedRecord(app.data, a.id)).length;
    const block = appointment.type === 'block';
    const details = [
      list.length > 1
        ? `${list.length} occurrences will be deleted.`
        : `${block ? 'This blocked time' : 'This appointment'} on ${app.date(appointment.date)} will be deleted.`,
    ];
    if (deposits) details.push('Deposits recorded only for these appointments will also be removed.');
    if (records) details.push('Linked service records and their payments will be kept.');
    details.push('You can undo this action immediately afterward.');

    const result = await app.remove((tx) => {
      const current = tx.get('appointments', appointment.id);
      if (!current) throw new Error('This appointment no longer exists.');
      const targets = which === 'future' ? futureOf(tx.all('appointments'), current).map((a) => a.id) : [current.id];
      // Keep the deletion limited to the occurrences described in the confirmation.
      targets.filter((id) => ids.includes(id)).forEach((id) => deleteAppointment(tx, id));
    }, {
      title: block ? 'Delete blocked time?' : list.length > 1 ? 'Delete recurring appointments?' : 'Delete appointment?',
      message: details.join(' '),
      success: block ? 'Blocked time deleted' : list.length > 1 ? 'Appointments deleted' : 'Appointment deleted',
    });
    if (result) {
      setChoosing(false);
      onDeleted?.();
    }
  };

  const futureCount = appointment ? futureOf(app.data.appointments, appointment).length : 0;
  const requestDelete = () => {
    if (!appointment) return;
    if (appointment.seriesId) {
      setScope('single');
      setChoosing(true);
    } else {
      perform('single');
    }
  };

  const deleteDialog = choosing ? (
    <Dialog open onClose={() => setChoosing(false)} fullWidth maxWidth="xs">
      <DialogTitle>Delete recurring {appointment?.type === 'block' ? 'blocked time' : 'appointment'}</DialogTitle>
      <DialogContent>
        <RadioGroup value={scope} onChange={(e) => setScope(e.target.value)}>
          <FormControlLabel value="single" control={<Radio />} label="Only this occurrence" sx={{ minHeight: 48 }} />
          <FormControlLabel value="future" control={<Radio />}
            label={`This and future occurrences (${futureCount})`} sx={{ minHeight: 48 }} />
        </RadioGroup>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button color="inherit" onClick={() => setChoosing(false)}>Cancel</Button>
        <Button variant="contained" color="error" onClick={() => perform(scope)}>Continue</Button>
      </DialogActions>
    </Dialog>
  ) : null;

  return { requestDelete, deleteDialog };
}

export function CompletionDialog({ appointmentId, onClose }) {
  const app = useApp();
  const a = app.data.appointments.find((x) => x.id === appointmentId);
  if (!a) return null;
  const record = linkedRecord(app.data, a.id);

  const proceed = () => {
    const current = linkedRecord(app.data, a.id);
    onClose();
    if (current) app.open('recordView', { id: current.id });
    else app.open('recordForm', { appointmentId: a.id });
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{record ? 'Service record already exists' : 'Appointment completed'}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          <Typography>
            {clientName(app.data, a.clientId)} · {appointmentTitle(app.data, a)}
          </Typography>
          <Typography color="text.secondary">
            {record
              ? 'This appointment already has a service record and payment.'
              : 'Create the service record and payment now, or invoice the client and collect payment later.'}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button color="inherit" onClick={onClose}>{record ? 'Close' : 'Later'}</Button>
        <Button variant="outlined" onClick={() => {
          onClose();
          openInvoiceFor(app, { appointmentId: a.id, recordId: record?.id });
        }}>Invoice</Button>
        <Button variant="contained" onClick={proceed}>
          {record ? 'View service record' : 'Create service record and payment'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
