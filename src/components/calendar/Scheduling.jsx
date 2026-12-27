import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, FormControlLabel, Stack, Switch, TextField, Typography,
} from '@mui/material';
import { useApp } from '../../context.jsx';
import { FormDialog, Grid } from '../common.jsx';
import { DAYS, DEFAULT_SETTINGS } from '../../lib/constants.js';
import {
  appointmentRange, findConflicts, isActiveAppointment, saveAppointment,
} from '../../lib/domain.js';
import { getSettings } from '../../lib/store.js';
import { addDays, diffDays, minutes, timeFromMinutes, today, toDate, uid } from '../../lib/utils.js';
import {
  ConflictList, Missing, WEEK_ORDER, defaultStart, linkedRecord, useDeleteAppointment, validDate, validTime,
} from './shared.jsx';

export function BlockForm({ id, date, onClose }) {
  const app = useApp();
  const existing = id ? app.data.appointments.find((a) => a.id === id) : null;
  const [values, setValues] = useState(() => {
    const d = existing?.date || (validDate(date) ? date : today());
    const start = existing && !existing.allDay ? existing.time : defaultStart(app, d);
    const endMinutes = existing && !existing.allDay
      ? minutes(existing.time) + Number(existing.duration || 0)
      : Math.min(minutes(start) + 60, 1440);
    return {
      title: existing?.title || 'Personal time',
      date: d,
      endDate: d,
      allDay: Boolean(existing?.allDay),
      time: start,
      end: endMinutes >= 1440 ? '24:00' : timeFromMinutes(endMinutes),
      notes: existing?.notes || '',
    };
  });
  const [errors, setErrors] = useState({});
  const { requestDelete, deleteDialog } = useDeleteAppointment(existing, onClose);

  const set = (name, value) => {
    setValues((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'date' && (!prev.endDate || prev.endDate < value || prev.endDate === prev.date) ? { endDate: value } : {}),
    }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const endMinutes = values.end === '24:00' ? 1440 : minutes(values.end);
  const duration = values.allDay ? 1440 : endMinutes - minutes(values.time);

  const candidates = useMemo(() => {
    if (!validDate(values.date)) return [];
    let dates = [values.date];
    if (!id && values.allDay) {
      if (!validDate(values.endDate)) return [];
      const count = diffDays(values.endDate, values.date) + 1;
      if (count < 1 || count > 90) return [];
      dates = Array.from({ length: count }, (_, i) => addDays(values.date, i));
    }
    if (!values.allDay && (!validTime(values.time) || duration <= 0)) return [];
    return dates.map((d) => ({
      id, type: 'block', date: d, time: values.allDay ? '00:00' : values.time,
      duration, allDay: values.allDay, status: 'Booked',
    }));
  }, [id, values.date, values.endDate, values.allDay, values.time, duration]);

  const conflicts = useMemo(() => candidates.flatMap((c) => findConflicts(app.data, c)), [candidates, app.data]);

  if (id && !existing) return <Missing title="Blocked time" onClose={onClose} />;

  const submit = async () => {
    const errs = {};
    if (!values.title.trim()) errs.title = 'Enter a reason for blocking this time.';
    if (!validDate(values.date)) errs.date = 'Choose a valid date.';
    if (!id && values.allDay) {
      if (!validDate(values.endDate)) errs.endDate = 'Choose a valid end date.';
      else if (values.endDate < values.date) errs.endDate = 'The end date must be on or after the start date.';
      else if (diffDays(values.endDate, values.date) + 1 > 90) errs.endDate = 'You can block up to 90 consecutive days at a time.';
    }
    if (!values.allDay) {
      if (!validTime(values.time)) errs.time = 'Choose a start time.';
      if (values.end !== '24:00' && !validTime(values.end)) errs.end = 'Choose an end time.';
      else if (validTime(values.time) && duration <= 0) errs.end = 'The end time must be after the start time.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) throw new Error('Please correct the highlighted fields.');
    if (conflicts.length) throw new Error('This time overlaps an existing appointment or blocked time. Reschedule those entries or choose another time.');

    await app.run((tx) => {
      const current = id ? tx.get('appointments', id) : null;
      if (id && !current) throw new Error('This blocked time no longer exists.');
      const seriesId = candidates.length > 1 ? uid() : current?.seriesId;
      return candidates.map((c) => saveAppointment(tx, {
        ...(current || {}),
        ...c,
        id: current?.id || uid(),
        title: values.title.trim(),
        notes: values.notes.trim(),
        price: 0,
        deposit: 0,
        status: current?.status || 'Booked',
        ...(seriesId ? { seriesId } : {}),
      }, []));
    }, { message: values.allDay ? 'Day off saved' : 'Time blocked', throwError: true });
    onClose();
  };

  return (
    <>
      <FormDialog
        title={id ? 'Edit blocked time' : 'Block time'}
        onClose={onClose}
        onSubmit={submit}
        submitLabel="Save blocked time"
        deleteAction={existing && <Button color="error" onClick={requestDelete}>Delete</Button>}
      >
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            {['Personal time', 'Day off', 'Lunch break', 'Vacation', 'Training'].map((label) => (
              <Chip key={label} label={label} onClick={() => {
                setValues((prev) => ({
                  ...prev, title: label,
                  allDay: ['Day off', 'Vacation'].includes(label) ? true : prev.allDay,
                }));
              }} color={values.title === label ? 'primary' : 'default'}
                variant={values.title === label ? 'filled' : 'outlined'} sx={{ minHeight: 40 }} />
            ))}
          </Stack>
          <TextField label="Reason" required value={values.title} onChange={(e) => set('title', e.target.value)}
            error={Boolean(errors.title)} helperText={errors.title || ''} />
          <FormControlLabel control={<Switch checked={values.allDay} onChange={(e) => set('allDay', e.target.checked)} />}
            label="All day / day off" />
          <Grid columns={2}>
            <TextField type="date" label={!id && values.allDay ? 'First day' : 'Date'} required value={values.date}
              sx={!values.allDay ? { gridColumn: '1 / -1' } : undefined}
              onChange={(e) => set('date', e.target.value)} error={Boolean(errors.date)} helperText={errors.date || ''}
              slotProps={{ inputLabel: { shrink: true } }} />
            {!id && values.allDay && (
              <TextField type="date" label="Last day" required value={values.endDate}
                onChange={(e) => set('endDate', e.target.value)} error={Boolean(errors.endDate)} helperText={errors.endDate || ''}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: values.date } }} />
            )}
            {!values.allDay && (
              <>
                <TextField type="time" label="Start time" required value={values.time}
                  onChange={(e) => set('time', e.target.value)} error={Boolean(errors.time)} helperText={errors.time || ''}
                  slotProps={{ inputLabel: { shrink: true } }} />
                {values.end === '24:00' ? (
                  <Stack spacing={0.5}>
                    <Typography variant="body2">Ends at midnight</Typography>
                    <Button onClick={() => set('end', '23:59')}>Change end time</Button>
                  </Stack>
                ) : (
                  <TextField type="time" label="End time" required value={values.end}
                    onChange={(e) => set('end', e.target.value)} error={Boolean(errors.end)} helperText={errors.end || ''}
                    slotProps={{ inputLabel: { shrink: true } }} />
                )}
              </>
            )}
          </Grid>
          {conflicts.length > 0 && (
            <Alert severity="error">
              This blocked time overlaps existing entries. Reschedule or cancel them, or choose another time.
              <ConflictList conflicts={conflicts} />
            </Alert>
          )}
          <TextField label="Notes" multiline minRows={2} value={values.notes} onChange={(e) => set('notes', e.target.value)} />
        </Stack>
      </FormDialog>
      {deleteDialog}
    </>
  );
}

export function WorkingHoursDialog({ onClose }) {
  const app = useApp();
  const [hours, setHours] = useState(() => Object.fromEntries(
    DAYS.map((_, i) => [i, { ...DEFAULT_SETTINGS.workingHours[i], ...(app.settings.workingHours?.[i] || {}) }]),
  ));
  const [errors, setErrors] = useState({});

  const update = (day, patch) => {
    setHours((prev) => ({ ...prev, [day]: { ...prev[day], ...patch } }));
    setErrors((prev) => ({ ...prev, [day]: undefined }));
  };

  const affected = useMemo(() => app.data.appointments.filter((a) => {
    if (a.type === 'block' || a.date < today() || !isActiveAppointment(a) || linkedRecord(app.data, a.id)) return false;
    const h = hours[toDate(a.date).getDay()];
    if (!h?.open) return true;
    const [start, end] = appointmentRange(a);
    return start < minutes(h.start) || end > minutes(h.end);
  }), [app.data, hours]);

  const submit = async () => {
    const errs = {};
    DAYS.forEach((day, i) => {
      const h = hours[i];
      if (!h.open) return;
      if (!validTime(h.start) || !validTime(h.end)) errs[i] = `Enter opening and closing times for ${day}.`;
      else if (minutes(h.end) <= minutes(h.start)) errs[i] = `${day}: closing time must be after opening time.`;
    });
    setErrors(errs);
    if (Object.keys(errs).length) throw new Error('Please correct the highlighted working hours.');

    const cleaned = Object.fromEntries(DAYS.map((_, i) => {
      const h = hours[i];
      return [i, {
        open: Boolean(h.open),
        start: validTime(h.start) ? h.start : DEFAULT_SETTINGS.workingHours[i].start,
        end: validTime(h.end) ? h.end : DEFAULT_SETTINGS.workingHours[i].end,
      }];
    }));
    await app.run((tx) => tx.put('settings', {
      ...getSettings(tx.data), id: 'settings', workingHours: cleaned,
    }), { message: 'Working hours saved', throwError: true });
    onClose();
  };

  return (
    <FormDialog title="Working hours" onClose={onClose} onSubmit={submit} maxWidth="sm">
      <Stack spacing={1.5}>
        <Button sx={{ alignSelf: 'flex-start' }} variant="outlined" onClick={() => {
          setHours((prev) => Object.fromEntries(DAYS.map((_, i) => [
            i, i >= 1 && i <= 5 ? { ...prev[1] } : prev[i],
          ])));
          setErrors({});
        }}>
          Copy Monday to all weekdays
        </Button>
        {WEEK_ORDER.map((i) => (
          <Box key={i} sx={{ p: 1.5, border: 1, borderColor: errors[i] ? 'error.main' : 'divider', borderRadius: '16px' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: '150px 1fr 1fr' }, gap: 1, alignItems: 'center' }}>
              <FormControlLabel sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, m: 0 }}
                control={<Switch checked={Boolean(hours[i].open)} onChange={(e) => update(i, { open: e.target.checked })} />}
                label={DAYS[i]} />
              {hours[i].open ? (
                <>
                  <TextField type="time" label="Opens" value={hours[i].start} onChange={(e) => update(i, { start: e.target.value })}
                    error={Boolean(errors[i])} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'aria-label': `${DAYS[i]} opening time` } }} />
                  <TextField type="time" label="Closes" value={hours[i].end} onChange={(e) => update(i, { end: e.target.value })}
                    error={Boolean(errors[i])} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'aria-label': `${DAYS[i]} closing time` } }} />
                </>
              ) : (
                <Typography color="text.secondary" sx={{ gridColumn: { xs: '1 / -1', sm: 'span 2' } }}>Closed</Typography>
              )}
            </Box>
            {errors[i] && <Typography variant="caption" color="error" component="div" sx={{ mt: 0.75 }}>{errors[i]}</Typography>}
          </Box>
        ))}
        {affected.length > 0 && (
          <Alert severity="warning">
            {affected.length} upcoming appointment{affected.length === 1 ? ' falls' : 's fall'} outside these hours. Existing appointments will remain booked.
          </Alert>
        )}
      </Stack>
    </FormDialog>
  );
}
