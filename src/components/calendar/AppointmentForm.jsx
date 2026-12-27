import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, FormControlLabel, MenuItem, Stack, Switch,
  TextField, Typography,
} from '@mui/material';
import RepeatIcon from '@mui/icons-material/Repeat';
import { useApp } from '../../context.jsx';
import { ClientPicker, FormDialog, Grid, SearchField } from '../common.jsx';
import { APPOINTMENT_STATUSES, PAYMENT_METHODS } from '../../lib/constants.js';
import {
  appointmentServices, findConflicts, saveAppointment, serviceSnapshot, sorted, workingHoursIssue,
} from '../../lib/domain.js';
import { formatDuration, minutes, num, round, sum, today, uid } from '../../lib/utils.js';
import {
  CompletionDialog, ConflictList, Missing, blank, defaultStart, formatMinute,
  linkedRecord, occurrenceDates, useDeleteAppointment, validDate, validTime,
} from './shared.jsx';

export default function AppointmentForm({ id, clientId, date, time, onClose }) {
  const app = useApp();
  const { data } = app;
  const existing = id ? data.appointments.find((a) => a.id === id) : null;
  const linked = id ? linkedRecord(data, id) : null;
  const [completedId, setCompletedId] = useState(null);
  const [search, setSearch] = useState('');
  const [errors, setErrors] = useState({});

  const [selected, setSelected] = useState(() => (id ? appointmentServices(data, id).map((s) => {
    const { id: _id, appointmentId: _appointmentId, ...snapshot } = s;
    return snapshot;
  }) : []));

  const [values, setValues] = useState(() => {
    const initialDate = existing?.date || (validDate(date) ? date : today());
    return {
      clientId: existing?.clientId || clientId || '',
      date: initialDate,
      time: existing?.time || (validTime(time) ? time : defaultStart(app, initialDate)),
      duration: existing?.duration ?? 0,
      price: existing?.price ?? 0,
      deposit: existing?.deposit ?? 0,
      depositMethod: existing?.depositMethod || 'Cash',
      notes: existing?.notes || '',
      status: existing?.status || 'Booked',
      allowOutsideHours: Boolean(existing?.allowOutsideHours),
      repeat: false,
      every: 6,
      unit: 'weeks',
      count: 4,
    };
  });

  const { requestDelete, deleteDialog } = useDeleteAppointment(existing, onClose);

  const scheduleKeys = ['date', 'time', 'duration', 'repeat', 'every', 'unit', 'count', 'status'];
  const set = (name, value) => {
    setValues((prev) => ({
      ...prev,
      [name]: value,
      ...(scheduleKeys.includes(name) && prev[name] !== value ? { allowOutsideHours: false } : {}),
    }));
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  };

  const calculatedDuration = selected.reduce((total, s) => total + num(s.duration), 0);
  const calculatedPrice = sum(selected, (s) => s.price);

  const changeServices = (next) => {
    setSelected(next);
    setValues((prev) => ({
      ...prev,
      duration: next.reduce((total, s) => total + num(s.duration), 0),
      price: sum(next, (s) => s.price),
      allowOutsideHours: false,
    }));
    setErrors((prev) => ({ ...prev, services: undefined, duration: undefined, price: undefined }));
  };

  const toggleService = (service) => {
    if (selected.some((s) => s.serviceId === service.id)) {
      changeServices(selected.filter((s) => s.serviceId !== service.id));
    } else {
      const snapshot = serviceSnapshot(data, service);
      if (snapshot) changeServices([...selected, snapshot]);
    }
  };

  const repeat = values.repeat
    ? { every: Number(values.every), unit: values.unit, count: Number(values.count) }
    : null;

  const analysis = useMemo(() => {
    if (!validDate(values.date) || !validTime(values.time) || num(values.duration) <= 0) {
      return { conflicts: [], hours: [], dates: [], midnight: false };
    }
    const dates = occurrenceDates(values.date, values.repeat
      ? { every: values.every, unit: values.unit, count: values.count }
      : null);
    const conflicts = [];
    const hours = [];
    dates.forEach((d, i) => {
      const candidate = {
        id: i === 0 ? id : undefined,
        type: 'appointment',
        date: d,
        time: values.time,
        duration: num(values.duration),
        status: i === 0 ? values.status : 'Booked',
      };
      findConflicts(data, candidate).forEach((c) => {
        if (!conflicts.some((x) => x.id === c.id)) conflicts.push(c);
      });
      const issue = workingHoursIssue(data, candidate);
      if (issue && !['Cancelled', 'No-Show'].includes(candidate.status)) hours.push({ date: d, issue });
    });
    return {
      conflicts, hours, dates,
      midnight: minutes(values.time) + num(values.duration) > 1440,
    };
  }, [data, id, values.date, values.time, values.duration, values.status, values.repeat, values.every, values.unit, values.count]);

  if (completedId) {
    return <CompletionDialog appointmentId={completedId} onClose={onClose} />;
  }
  if (id && !existing) return <Missing onClose={onClose} />;

  const client = data.clients.find((c) => c.id === values.clientId);
  const query = search.trim().toLowerCase();
  const groups = sorted(data.categories)
    .filter((c) => !c.hidden)
    .map((c) => ({
      category: c,
      services: sorted(data.services.filter((s) =>
        s.categoryId === c.id && s.active !== false && !s.hidden &&
        (!query || `${s.name} ${c.name}`.toLowerCase().includes(query)))),
    }))
    .filter((g) => g.services.length);

  const startingFrom = selected.some((s) => data.services.find((x) => x.id === s.serviceId)?.startingFrom);
  const differs = num(values.duration) !== calculatedDuration || round(values.price) !== calculatedPrice;

  const submit = async () => {
    const errs = {};
    const clientValue = linked ? existing.clientId : values.clientId;
    const depositValue = linked ? existing.deposit : values.deposit;

    if (!clientValue || !data.clients.some((c) => c.id === clientValue)) errs.clientId = 'Choose a client or add a new one.';
    if (!validDate(values.date)) errs.date = 'Choose a valid date.';
    if (!validTime(values.time)) errs.time = 'Choose a start time.';
    if (!selected.length) errs.services = 'Choose at least one service.';
    if (blank(values.duration) || !Number.isInteger(Number(values.duration)) || Number(values.duration) <= 0) {
      errs.duration = 'Enter a duration in whole minutes greater than zero.';
    } else if (validTime(values.time) && minutes(values.time) + Number(values.duration) > 1440) {
      errs.duration = 'The appointment must end by midnight. Choose an earlier time or a shorter duration.';
    }
    if (blank(values.price) || !Number.isFinite(Number(values.price)) || Number(values.price) < 0) {
      errs.price = 'Enter a valid estimated price of zero or more.';
    }
    if (blank(depositValue) || !Number.isFinite(Number(depositValue)) || Number(depositValue) < 0) {
      errs.deposit = 'Enter a valid deposit of zero or more.';
    } else if (!errs.price && Number(depositValue) > Number(values.price)) {
      errs.deposit = 'The deposit cannot be greater than the estimated price.';
    }
    if (!APPOINTMENT_STATUSES.includes(values.status)) errs.status = 'Choose a status.';
    if (values.repeat) {
      if (!Number.isInteger(Number(values.every)) || Number(values.every) < 1 || Number(values.every) > 365) {
        errs.every = 'Enter a whole number between 1 and 365.';
      }
      if (!Number.isInteger(Number(values.count)) || Number(values.count) < 2 || Number(values.count) > 52) {
        errs.count = 'Enter a whole number between 2 and 52.';
      }
    }
    setErrors(errs);
    if (Object.keys(errs).length) throw new Error('Please correct the highlighted fields.');
    if (analysis.conflicts.length) throw new Error('This time overlaps another appointment or blocked time. Choose a different time.');

    const saved = await app.run((tx) => {
      const current = id ? tx.get('appointments', id) : null;
      if (id && !current) throw new Error('This appointment no longer exists.');
      const record = id ? tx.find('service_records', (r) => r.appointmentId === id)[0] : null;
      const payload = {
        ...(current || {}),
        id: id || uid(),
        type: 'appointment',
        clientId: record ? current.clientId : values.clientId,
        date: values.date,
        time: values.time,
        duration: Number(values.duration),
        price: round(values.price),
        deposit: record ? num(current.deposit) : round(values.deposit),
        depositMethod: record ? (current.depositMethod || 'Cash') : values.depositMethod,
        notes: values.notes.trim(),
        status: record ? current.status : values.status,
        allowOutsideHours: Boolean(values.allowOutsideHours),
      };
      if (!record && payload.deposit > 0 && (!current || !current.depositDate)) {
        payload.depositDate = current?.depositDate || today();
      }
      if (repeat) payload.recurrence = { ...repeat };

      const inactive = ['Cancelled', 'No-Show'].includes(payload.status);
      const allowCancelled = inactive && !repeat && current &&
        current.date === payload.date && current.time === payload.time &&
        num(current.duration) === payload.duration;

      return saveAppointment(tx, payload, selected, {
        allowOutsideHours: Boolean(values.allowOutsideHours) || Boolean(allowCancelled),
        ...(repeat ? { repeat } : {}),
      });
    }, {
      message: repeat ? `${repeat.count} appointments saved` : id ? 'Appointment updated' : 'Appointment booked',
      throwError: true,
    });

    if (values.status === 'Completed' && existing?.status !== 'Completed' && saved?.id) {
      setCompletedId(saved.id);
    } else {
      onClose();
    }
  };

  // If a cancelled existing appointment is outside working hours, show the override as well.
  const cancelledHoursIssue = ['Cancelled', 'No-Show'].includes(values.status) &&
    validDate(values.date) && validTime(values.time) && num(values.duration) > 0
    ? workingHoursIssue(data, { ...values, type: 'appointment', duration: num(values.duration) })
    : '';
  const unchangedCancelled = cancelledHoursIssue && existing &&
    existing.date === values.date && existing.time === values.time &&
    num(existing.duration) === num(values.duration) && !values.repeat;
  const hoursWarnings = analysis.hours.length
    ? analysis.hours
    : cancelledHoursIssue && !unchangedCancelled
      ? [{ date: values.date, issue: cancelledHoursIssue }]
      : [];

  return (
    <>
      <FormDialog
        title={id ? 'Edit appointment' : 'New appointment'}
        onClose={onClose}
        onSubmit={submit}
        maxWidth="md"
        submitLabel={id ? 'Save changes' : values.repeat ? 'Book series' : 'Book appointment'}
        deleteAction={existing && <Button color="error" onClick={requestDelete}>Delete</Button>}
      >
        <Stack spacing={2.5}>
          {linked && (
            <Alert severity="info" action={
              <Button color="inherit" onClick={() => app.open('recordView', { id: linked.id })}>View record</Button>
            }>
              This appointment has a service record. The client, deposit, and status are locked to keep its payment history consistent.
            </Alert>
          )}

          <Box>
            <ClientPicker value={values.clientId} onChange={(v) => set('clientId', v)}
              error={errors.clientId} disabled={Boolean(linked)} />
            {client?.allergies && (
              <Alert severity="warning" sx={{ mt: 1 }}>Allergies: {client.allergies}</Alert>
            )}
          </Box>

          <Grid columns={2}>
            <TextField type="date" label="Date" required value={values.date}
              onChange={(e) => set('date', e.target.value)} error={Boolean(errors.date)} helperText={errors.date || ''}
              slotProps={{ inputLabel: { shrink: true } }} />
            <TextField type="time" label="Start time" required value={values.time}
              onChange={(e) => set('time', e.target.value)} error={Boolean(errors.time)} helperText={errors.time || ''}
              slotProps={{ inputLabel: { shrink: true } }} />
          </Grid>

          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 1 }}>
              <Typography variant="h6" component="h3" sx={{ fontSize: 18 }}>Services</Typography>
              <Typography variant="body2" color="text.secondary">{selected.length} selected</Typography>
            </Stack>
            {selected.length > 0 && (
              <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mb: 1.5 }}>
                {selected.map((s, i) => (
                  <Chip key={`${s.serviceId}-${i}`} label={s.name} color="primary" variant="outlined"
                    onDelete={() => changeServices(selected.filter((_, index) => index !== i))}
                    sx={{ height: 'auto', minHeight: 36, '& .MuiChip-label': { whiteSpace: 'normal', py: 0.5 } }} />
                ))}
              </Stack>
            )}
            {errors.services && <Alert severity="error" sx={{ mb: 1 }}>{errors.services}</Alert>}
            <SearchField value={search} onChange={setSearch} placeholder="Search services…" sx={{ mb: 1 }} />
            <Box sx={{ maxHeight: 300, overflowY: 'auto', border: 1, borderColor: errors.services ? 'error.main' : 'divider', borderRadius: '16px' }}>
              {groups.map(({ category, services }) => (
                <Box key={category.id}>
                  <Typography variant="caption" component="div"
                    sx={{ px: 1.5, py: 0.75, bgcolor: 'soft.main', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    {category.name}
                  </Typography>
                  {services.map((s) => {
                    const checked = selected.some((x) => x.serviceId === s.id);
                    return (
                      <Box component="label" key={s.id}
                        sx={{
                          display: 'flex', alignItems: 'center', gap: 0.5, pr: 1.5, minHeight: 52,
                          cursor: 'pointer', borderBottom: 1, borderColor: 'divider',
                          bgcolor: checked ? 'action.selected' : 'transparent',
                        }}>
                        <Checkbox checked={checked} onChange={() => toggleService(s)} />
                        <Box sx={{ flex: 1, minWidth: 0, py: 0.75 }}>
                          <Typography variant="body2" fontWeight={500}>{s.name}</Typography>
                          <Typography variant="caption" color="text.secondary">{formatDuration(s.duration)}</Typography>
                        </Box>
                        <Typography variant="body2" sx={{ textAlign: 'right' }}>
                          {s.startingFrom ? 'From ' : ''}{app.money(s.price)}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
              ))}
              {!groups.length && (
                <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                  {query ? 'No services match your search.' : 'No services are available. Add or activate services in the service menu.'}
                </Typography>
              )}
            </Box>
          </Box>

          <Box sx={{ p: 2, bgcolor: 'soft.main', borderRadius: '16px' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" useFlexGap flexWrap="wrap" spacing={1} sx={{ mb: 1.5 }}>
              <Typography fontWeight={600}>
                {formatDuration(num(values.duration))} · {startingFrom ? 'From ' : ''}{app.money(num(values.price))}
              </Typography>
              {validTime(values.time) && num(values.duration) > 0 && !analysis.midnight && (
                <Typography variant="body2" color="text.secondary">
                  Ends at {formatMinute(app, minutes(values.time) + num(values.duration))}
                </Typography>
              )}
            </Stack>
            <Grid columns={2}>
              <TextField type="number" label="Duration (minutes)" required value={values.duration}
                onChange={(e) => set('duration', e.target.value)}
                error={Boolean(errors.duration)} helperText={errors.duration || 'Calculated from selected services'}
                slotProps={{ htmlInput: { min: 1, max: 1440, step: 1, inputMode: 'numeric' } }} />
              <TextField type="number" label={`Estimated price (${app.settings.currency || 'USD'})`} required value={values.price}
                onChange={(e) => set('price', e.target.value)}
                error={Boolean(errors.price)} helperText={errors.price || 'Calculated from selected services'}
                slotProps={{ htmlInput: { min: 0, step: 0.01, inputMode: 'decimal' } }} />
            </Grid>
            {differs && selected.length > 0 && (
              <Button size="small" sx={{ mt: 1 }} onClick={() => setValues((prev) => ({
                ...prev, duration: calculatedDuration, price: calculatedPrice, allowOutsideHours: false,
              }))}>
                Reset to selected services ({formatDuration(calculatedDuration)}, {app.money(calculatedPrice)})
              </Button>
            )}
          </Box>

          <Grid columns={2}>
            <TextField type="number" label="Deposit paid" value={linked ? num(existing.deposit) : values.deposit}
              disabled={Boolean(linked)} onChange={(e) => set('deposit', e.target.value)}
              error={Boolean(errors.deposit)}
              helperText={errors.deposit || (linked ? 'Linked to the saved service record' : values.repeat ? 'Applies to the first appointment only' : 'Enter 0 if no deposit was paid')}
              slotProps={{ htmlInput: { min: 0, step: 0.01, inputMode: 'decimal' } }} />
            <TextField select label="Deposit payment method"
              value={linked ? (existing.depositMethod || 'Cash') : values.depositMethod}
              disabled={Boolean(linked) || num(values.deposit) <= 0}
              onChange={(e) => set('depositMethod', e.target.value)}>
              {PAYMENT_METHODS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
            </TextField>
            <TextField select label="Status" value={linked ? existing.status : values.status}
              disabled={Boolean(linked)} onChange={(e) => set('status', e.target.value)}
              error={Boolean(errors.status)} helperText={errors.status || ''}>
              {APPOINTMENT_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
            </TextField>
          </Grid>

          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: '16px', p: 1.5 }}>
            {existing?.seriesId && (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <RepeatIcon fontSize="small" color="primary" />
                <Typography variant="body2" color="text.secondary">
                  This appointment is part of a recurring series. Changes here apply to this occurrence.
                </Typography>
              </Stack>
            )}
            <FormControlLabel
              control={<Switch checked={values.repeat} onChange={(e) => set('repeat', e.target.checked)} />}
              label={existing ? 'Create additional recurring appointments' : 'Repeat this appointment'}
            />
            {values.repeat && (
              <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                <Grid columns={3}>
                  <TextField type="number" label="Repeat every" value={values.every}
                    onChange={(e) => set('every', e.target.value)} error={Boolean(errors.every)} helperText={errors.every || ''}
                    slotProps={{ htmlInput: { min: 1, max: 365, step: 1, inputMode: 'numeric' } }} />
                  <TextField select label="Unit" value={values.unit} onChange={(e) => set('unit', e.target.value)}>
                    <MenuItem value="days">Days</MenuItem>
                    <MenuItem value="weeks">Weeks</MenuItem>
                    <MenuItem value="months">Months</MenuItem>
                  </TextField>
                  <TextField type="number" label="Total appointments" value={values.count}
                    onChange={(e) => set('count', e.target.value)} error={Boolean(errors.count)}
                    helperText={errors.count || 'Including this appointment'}
                    slotProps={{ htmlInput: { min: 2, max: 52, step: 1, inputMode: 'numeric' } }} />
                </Grid>
                {analysis.dates.length > 1 && (
                  <Typography variant="body2" color="text.secondary">
                    {analysis.dates.length} appointments, from {app.date(analysis.dates[0])} to {app.date(analysis.dates[analysis.dates.length - 1])}.
                  </Typography>
                )}
              </Stack>
            )}
          </Box>

          <Box aria-live="polite">
            <Stack spacing={1.5}>
              {analysis.conflicts.length > 0 && (
                <Alert severity="error">
                  This booking overlaps {analysis.conflicts.length === 1 ? 'an existing entry' : `${analysis.conflicts.length} existing entries`}. Choose another time.
                  <ConflictList conflicts={analysis.conflicts} />
                </Alert>
              )}
              {analysis.midnight && <Alert severity="error">The appointment extends past midnight. Choose an earlier start time or shorten its duration.</Alert>}
              {hoursWarnings.length > 0 && (
                <Alert severity="warning">
                  {hoursWarnings.length === 1
                    ? `${hoursWarnings[0].issue} (${app.date(hoursWarnings[0].date)})`
                    : (
                      <>
                        {hoursWarnings.length} appointments fall outside your working hours.
                        <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.25 }}>
                          {hoursWarnings.map((h) => <li key={h.date}>{app.date(h.date)}: {h.issue}</li>)}
                        </Box>
                      </>
                    )}
                  <Box>
                    <FormControlLabel
                      control={<Checkbox checked={values.allowOutsideHours}
                        onChange={(e) => setValues((prev) => ({ ...prev, allowOutsideHours: e.target.checked }))} />}
                      label="Book outside working hours anyway"
                    />
                  </Box>
                </Alert>
              )}
              {selected.length > 0 && analysis.dates.length > 0 && !analysis.conflicts.length &&
                !analysis.midnight && !hoursWarnings.length && !['Cancelled', 'No-Show'].includes(values.status) && (
                  <Alert severity="success">
                    {analysis.dates.length > 1 ? 'All selected dates are available.' : 'This time is available.'}
                  </Alert>
                )}
            </Stack>
          </Box>

          <TextField label="Notes" multiline minRows={3} value={values.notes} onChange={(e) => set('notes', e.target.value)} />
        </Stack>
      </FormDialog>
      {deleteDialog}
    </>
  );
}
