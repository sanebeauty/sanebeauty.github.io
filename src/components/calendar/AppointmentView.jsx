import React, { useState } from 'react';
import {
  Alert, Box, Button, Chip, Divider, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import EmailOutlined from '@mui/icons-material/EmailOutlined';
import NotificationsOutlined from '@mui/icons-material/NotificationsOutlined';
import EventAvailableOutlined from '@mui/icons-material/EventAvailableOutlined';
import ContentCopy from '@mui/icons-material/ContentCopy';
import RepeatIcon from '@mui/icons-material/Repeat';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import { useApp } from '../../context.jsx';
import { findInvoice } from '../../lib/invoices.js';
import { openInvoiceFor } from '../../pages/Invoices.jsx';
import { ClientAvatar, Detail, FormDialog, Grid, StatusChip } from '../common.jsx';
import { APPOINTMENT_STATUSES } from '../../lib/constants.js';
import {
  appointmentRange, appointmentServices, appointmentTitle, findConflicts,
  setAppointmentStatus, sortAppointments, workingHoursIssue,
} from '../../lib/domain.js';
import { addDays, contactLinks, downloadBlob, formatDuration, num, timeFromMinutes } from '../../lib/utils.js';
import {
  CompletionDialog, ConflictList, Missing, linkedRecord, rangeLabel, useDeleteAppointment,
} from './shared.jsx';

function reminderLabel(m) {
  if (m === 1440) return '1 day';
  if (m >= 60 && m % 60 === 0) return `${m / 60} hour${m === 60 ? '' : 's'}`;
  return `${m} minutes`;
}

const icsEscape = (value) => String(value || '')
  .replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

function downloadCalendarEvent(app, a) {
  const [start, end] = appointmentRange(a);
  const stamp = (date, total) => {
    const d = total >= 1440 ? addDays(date, 1) : date;
    const t = total >= 1440 ? '00:00' : timeFromMinutes(total);
    return `${d.replace(/-/g, '')}T${t.replace(':', '')}00`;
  };
  const client = app.data.clients.find((c) => c.id === a.clientId);
  const lead = num(app.settings.reminderMinutes) || 30;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sane Beauty//Calendar//EN',
    'BEGIN:VEVENT',
    `UID:${a.id}@sane-beauty`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART:${stamp(a.date, start)}`,
    `DTEND:${stamp(a.date, end)}`,
    `SUMMARY:${icsEscape(`${client?.name || 'Client'} — ${appointmentTitle(app.data, a)}`)}`,
    `DESCRIPTION:${icsEscape(a.notes || '')}`,
    `LOCATION:${icsEscape(app.settings.address || '')}`,
    'BEGIN:VALARM',
    `TRIGGER:-PT${lead}M`,
    'ACTION:DISPLAY',
    'DESCRIPTION:Upcoming salon appointment',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }), `appointment-${a.date}.ics`);
}

function Panel({ title, children }) {
  return (
    <Box sx={{ p: { xs: 1.5, sm: 2 }, border: 1, borderColor: 'divider', borderRadius: '16px' }}>
      <Typography variant="h6" component="h3" sx={{ fontSize: 18, mb: 1.5 }}>{title}</Typography>
      {children}
    </Box>
  );
}

export default function AppointmentView({ id, onClose }) {
  const app = useApp();
  const { data, settings } = app;
  const a = data.appointments.find((x) => x.id === id);
  const [completion, setCompletion] = useState(false);
  const [customMessage, setCustomMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [permission, setPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const { requestDelete, deleteDialog } = useDeleteAppointment(a, onClose);

  if (!a) return <Missing onClose={onClose} />;

  const conflicts = findConflicts(data, a);
  const series = a.seriesId ? sortAppointments(data.appointments.filter((x) => x.seriesId === a.seriesId)) : [];

  if (a.type === 'block') {
    return (
      <>
        <FormDialog title="Blocked time" onClose={onClose} hideSubmit
          deleteAction={<Button color="error" startIcon={<DeleteOutlined />} onClick={requestDelete}>Delete</Button>}
          extraActions={<Button variant="contained" startIcon={<EditOutlined />} onClick={() => {
            onClose();
            app.open('blockForm', { id: a.id });
          }}>Edit</Button>}>
          <Stack spacing={2}>
            <Typography variant="h6">{a.title || 'Blocked time'}</Typography>
            <Grid columns={2}>
              <Detail label="Date">{app.date(a.date)}</Detail>
              <Detail label="Time">{rangeLabel(app, a)}</Detail>
            </Grid>
            {a.notes && <Detail label="Notes">{a.notes}</Detail>}
            {series.length > 1 && <Chip icon={<RepeatIcon />} label={`${series.length} related blocked days`} sx={{ alignSelf: 'flex-start' }} />}
            {conflicts.length > 0 && <Alert severity="error">Overlapping entries<ConflictList conflicts={conflicts} /></Alert>}
          </Stack>
        </FormDialog>
        {deleteDialog}
      </>
    );
  }

  const client = data.clients.find((c) => c.id === a.clientId);
  const services = appointmentServices(data, a.id);
  const record = linkedRecord(data, a.id);
  const hoursIssue = workingHoursIssue(data, a);
  const active = ['Booked', 'Confirmed'].includes(a.status);
  const firstName = client?.name?.trim().split(/\s+/)[0] || 'there';
  const business = settings.businessName || 'Sané Beauty';
  const defaultMessage =
    `Hi ${firstName}, this is a friendly reminder of your appointment at ${business} on ${app.date(a.date)} at ${app.time(a.time)} for ${appointmentTitle(data, a)}.` +
    (settings.address ? ` Our address is ${settings.address}.` : '') +
    ' Please let us know if you need to reschedule. We look forward to seeing you!';
  const message = customMessage ?? defaultMessage;
  const links = contactLinks(client || {}, message, `Appointment reminder — ${business}`);
  const startingFrom = services.some((s) => data.services.find((x) => x.id === s.serviceId)?.startingFrom);

  const changeStatus = async (status) => {
    if (busy) return;
    if (status === a.status) {
      if (status === 'Completed') setCompletion(true);
      return;
    }
    if (['Cancelled', 'No-Show'].includes(status)) {
      const ok = await app.confirm({
        title: status === 'Cancelled' ? 'Cancel this appointment?' : 'Mark as no-show?',
        message: `The time slot will become available.${num(a.deposit) > 0 ? ' The recorded deposit will be kept.' : ''}`,
        confirmText: status === 'Cancelled' ? 'Cancel appointment' : 'Mark as no-show',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const result = await app.run((tx) => {
        const linked = tx.find('service_records', (r) => r.appointmentId === a.id)[0];
        if (linked && status !== 'Completed') {
          throw new Error('This appointment has a service record. Edit or delete that record before changing its status.');
        }
        setAppointmentStatus(tx, a.id, status);
      }, { message: `Appointment marked as ${status}` });
      if (result && status === 'Completed') setCompletion(true);
    } finally {
      setBusy(false);
    }
  };

  const markClientReminder = (channel) => {
    app.run((tx) => {
      if (tx.get('appointments', a.id)) {
        tx.update('appointments', a.id, {
          clientReminderAt: new Date().toISOString(),
          clientReminderChannel: channel,
        });
      }
    }, { message: '' });
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      app.notify('Reminder message copied');
    } catch {
      app.notify('Could not copy the message. Select the text and copy it manually.', 'error');
    }
  };

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      app.notify('This browser does not support device notifications.', 'info');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') app.notify('Device notifications enabled');
      else if (result === 'denied') app.notify('Notifications are blocked. You can allow them in your browser settings.', 'warning');
    } catch {
      app.notify('Could not enable device notifications.', 'error');
    }
  };

  const remindNow = async () => {
    const title = `Appointment with ${client?.name || 'client'}`;
    const body = `${appointmentTitle(data, a)} · ${app.date(a.date)} at ${app.time(a.time)}`;
    app.notify(`${title}: ${body}`, 'info');
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const options = { body, tag: `appointment-${a.id}` };
        const registration = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
        if (registration?.showNotification) await registration.showNotification(title, options);
        else new Notification(title, options);
      }
    } catch {
      // The in-app reminder above is still shown.
    }
  };

  return (
    <>
      <FormDialog
        title="Appointment details"
        onClose={onClose}
        hideSubmit
        maxWidth="sm"
        deleteAction={<Button color="error" startIcon={<DeleteOutlined />} onClick={requestDelete}>Delete</Button>}
        extraActions={<Button variant="outlined" startIcon={<EditOutlined />} onClick={() => {
          onClose();
          app.open('appointmentForm', { id: a.id });
        }}>Edit</Button>}
      >
        <Stack spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <ClientAvatar client={client} size={50} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" sx={{ overflowWrap: 'anywhere' }}>{client?.name || 'Unknown client'}</Typography>
              {client && (
                <Button size="small" sx={{ px: 0, minHeight: 30 }} onClick={() => {
                  app.closeAll();
                  app.go('client', { id: client.id });
                }}>View client profile</Button>
              )}
            </Box>
            <StatusChip status={a.status} />
          </Stack>

          {client?.allergies && <Alert severity="warning">Allergies: {client.allergies}</Alert>}
          {conflicts.length > 0 && (
            <Alert severity="error">This appointment overlaps other entries.<ConflictList conflicts={conflicts} /></Alert>
          )}
          {hoursIssue && active && <Alert severity="warning">{hoursIssue}</Alert>}

          <Box sx={{ p: 2, bgcolor: 'soft.main', borderRadius: '16px' }}>
            <Grid columns={2}>
              <Detail label="Date">{app.date(a.date)}</Detail>
              <Detail label="Time">{rangeLabel(app, a)}</Detail>
            </Grid>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>Services</Typography>
            <Stack spacing={1}>
              {services.map((s) => (
                <Stack key={s.id} direction="row" justifyContent="space-between" spacing={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={500}>{s.name}</Typography>
                    <Typography variant="caption" color="text.secondary">{formatDuration(s.duration)}</Typography>
                  </Box>
                  <Typography variant="body2">{app.money(s.price)}</Typography>
                </Stack>
              ))}
            </Stack>
            <Divider sx={{ my: 1.5 }} />
            <Grid columns={3} gap={1.5}>
              <Detail label="Duration">{formatDuration(a.duration)}</Detail>
              <Detail label="Estimated price">{startingFrom ? 'From ' : ''}{app.money(a.price)}</Detail>
              <Detail label="Deposit paid">
                {app.money(a.deposit)}{num(a.deposit) > 0 && a.depositMethod ? ` · ${a.depositMethod}` : ''}
              </Detail>
            </Grid>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Estimated balance: {app.money(Math.max(0, num(a.price) - num(a.deposit)))}
            </Typography>
          </Box>

          {a.notes && <Detail label="Notes">{a.notes}</Detail>}

          <Panel title="Status">
            <Stack spacing={1.5}>
              <TextField select label="Appointment status" value={a.status} disabled={busy || Boolean(record)}
                onChange={(e) => changeStatus(e.target.value)}
                helperText={record ? 'This appointment is linked to a service record.' : ''}>
                {APPOINTMENT_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
              </TextField>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {a.status === 'Booked' && (
                  <Button variant="outlined" disabled={busy} onClick={() => changeStatus('Confirmed')}>Confirm appointment</Button>
                )}
                {record ? (
                  <Button variant="contained" onClick={() => app.open('recordView', { id: record.id })}>View service record</Button>
                ) : a.status === 'Completed' ? (
                  <Button variant="contained" onClick={() => app.open('recordForm', { appointmentId: a.id })}>
                    Create service record and payment
                  </Button>
                ) : active ? (
                  <Button variant="contained" startIcon={<CheckCircleOutlined />} disabled={busy}
                    onClick={() => changeStatus('Completed')}>Mark as completed</Button>
                ) : null}
                {(record || active || a.status === 'Completed' || findInvoice(data, { appointmentId: a.id })) && (
                  <Button variant="outlined" startIcon={<RequestQuoteOutlined />}
                    onClick={() => openInvoiceFor(app, { appointmentId: a.id, recordId: record?.id })}>
                    {findInvoice(data, { appointmentId: a.id, recordId: record?.id }) ? 'View invoice' : 'Create invoice'}
                  </Button>
                )}
              </Stack>
            </Stack>
          </Panel>

          <Panel title="Remind the client">
            <Stack spacing={1.5}>
              <TextField label="Reminder message" multiline minRows={3} value={message}
                onChange={(e) => setCustomMessage(e.target.value)} />
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {[
                  ['SMS', links.sms, <SmsOutlined />],
                  ['WhatsApp', links.whatsapp, <WhatsApp />],
                  ['Email', links.email, <EmailOutlined />],
                ].map(([label, href, icon]) => (
                  <Button key={label} variant="outlined" startIcon={icon}
                    component={href && message.trim() ? 'a' : 'button'}
                    href={href && message.trim() ? href : undefined}
                    target={label === 'WhatsApp' && href ? '_blank' : undefined}
                    rel="noopener noreferrer"
                    disabled={!href || !message.trim()}
                    onClick={() => markClientReminder(label)}>
                    {label}
                  </Button>
                ))}
                <Button color="inherit" startIcon={<ContentCopy />} onClick={copyMessage} disabled={!message.trim()}>Copy</Button>
              </Stack>
              {!message.trim() && <Typography variant="caption" color="error">Enter a reminder message to send.</Typography>}
              {(!client?.phone || !client?.email) && (
                <Typography variant="caption" color="text.secondary">
                  {!client?.phone && !client?.email
                    ? 'Add a phone number or email address to this client’s profile to send a reminder.'
                    : !client?.phone
                      ? 'This client has no phone number saved.'
                      : 'This client has no email address saved.'}
                </Typography>
              )}
              {a.clientReminderAt && (
                <Typography variant="caption" color="text.secondary">
                  Last reminder opened via {a.clientReminderChannel || 'messaging'} on {app.date(a.clientReminderAt)}.
                </Typography>
              )}
            </Stack>
          </Panel>

          <Panel title="Your reminder">
            <Stack spacing={1.5}>
              <Typography variant="body2" color="text.secondary">
                {!active
                  ? 'Automatic reminders are only sent for booked and confirmed appointments.'
                  : settings.remindersEnabled
                    ? `You will be reminded ${reminderLabel(num(settings.reminderMinutes))} before this appointment.`
                    : 'Automatic appointment reminders are turned off in Settings.'}
              </Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Button variant="outlined" startIcon={<NotificationsOutlined />} onClick={remindNow}>Remind me now</Button>
                {permission !== 'granted' && permission !== 'unsupported' && (
                  <Button variant="outlined" onClick={enableNotifications}>Enable device notifications</Button>
                )}
                <Button variant="outlined" startIcon={<EventAvailableOutlined />} onClick={() => {
                  downloadCalendarEvent(app, a);
                  app.notify('Calendar file downloaded');
                }}>Add to device calendar</Button>
                <Button color="inherit" onClick={() => {
                  app.closeAll();
                  app.go('settings');
                }}>Reminder settings</Button>
              </Stack>
            </Stack>
          </Panel>

          {series.length > 1 && (
            <Panel title="Recurring series">
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Appointment {series.findIndex((x) => x.id === a.id) + 1} of {series.length}
                {a.recurrence ? ` · every ${a.recurrence.every} ${a.recurrence.every === 1 ? a.recurrence.unit.replace(/s$/, '') : a.recurrence.unit}` : ''}
              </Typography>
              <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ maxHeight: 180, overflowY: 'auto' }}>
                {series.map((x) => (
                  <Chip key={x.id} label={app.date(x.date)}
                    color={x.id === a.id ? 'primary' : 'default'}
                    variant={x.id === a.id ? 'filled' : 'outlined'}
                    onClick={x.id === a.id ? undefined : () => {
                      onClose();
                      app.open('appointmentView', { id: x.id });
                    }}
                    sx={{ minHeight: 36 }} />
                ))}
              </Stack>
            </Panel>
          )}
        </Stack>
      </FormDialog>
      {completion && <CompletionDialog appointmentId={a.id} onClose={() => setCompletion(false)} />}
      {deleteDialog}
    </>
  );
}
