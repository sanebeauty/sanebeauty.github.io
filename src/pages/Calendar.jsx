import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, ButtonBase, Card, Chip, FormControlLabel, IconButton, Stack,
  Switch, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import RepeatIcon from '@mui/icons-material/Repeat';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import { useApp } from '../context.jsx';
import { Empty, PageHeader, Section, StatusChip } from '../components/common.jsx';
import { DAYS } from '../lib/constants.js';
import {
  appointmentRange, appointmentTitle, findConflicts, isActiveAppointment,
  sortAppointments, workingHoursIssue,
} from '../lib/domain.js';
import {
  addDays, addMonths, diffDays, minutes, num, startOfMonth, startOfWeek, sum, timeFromMinutes, today, toDate,
} from '../lib/utils.js';
import {
  defaultStart, entryName, formatMinute, longDate, rangeLabel, validDate,
} from '../components/calendar/shared.jsx';
import AppointmentForm from '../components/calendar/AppointmentForm.jsx';
import AppointmentView from '../components/calendar/AppointmentView.jsx';
import { BlockForm, WorkingHoursDialog } from '../components/calendar/Scheduling.jsx';

export { AppointmentForm, AppointmentView, BlockForm };

function statusColor(theme, a) {
  if (a.type === 'block') return theme.palette.secondary.main;
  switch (a.status) {
    case 'Confirmed': return theme.palette.success.main;
    case 'Completed': return theme.palette.primary.main;
    case 'Cancelled': return theme.palette.text.secondary;
    case 'No-Show': return theme.palette.error.main;
    default: return theme.palette.info.main;
  }
}

function openEntry(app, a) {
  if (a.type === 'block') app.open('blockForm', { id: a.id });
  else app.open('appointmentView', { id: a.id });
}

function hoursLabel(app, day) {
  const h = app.settings.workingHours[toDate(day).getDay()];
  return h?.open ? `${app.time(h.start)} – ${app.time(h.end)}` : 'Closed';
}

function EntryCard({ a, compact = false }) {
  const app = useApp();
  const conflicts = findConflicts(app.data, a);
  const outside = a.type !== 'block' && isActiveAppointment(a) && workingHoursIssue(app.data, a);
  const inactive = !isActiveAppointment(a);
  const block = a.type === 'block';

  return (
    <ButtonBase
      onClick={() => openEntry(app, a)}
      aria-label={`${entryName(app.data, a)}, ${rangeLabel(app, a)}${block ? ', blocked time' : `, ${a.status}`}`}
      sx={(theme) => {
        const color = statusColor(theme, a);
        return {
          display: 'block', width: '100%', textAlign: 'left', minHeight: 56,
          p: compact ? 1 : 1.5, borderRadius: '14px',
          bgcolor: alpha(color, theme.palette.mode === 'dark' ? 0.16 : 0.10),
          border: 1, borderColor: conflicts.length ? theme.palette.error.main : 'transparent',
          borderLeft: `4px solid ${conflicts.length ? theme.palette.error.main : color}`,
          opacity: inactive ? 0.65 : 1,
          backgroundImage: block
            ? `repeating-linear-gradient(135deg, transparent, transparent 8px, ${alpha(color, 0.08)} 8px, ${alpha(color, 0.08)} 16px)`
            : 'none',
          '&:hover': { bgcolor: alpha(color, 0.22) },
          '&.Mui-focusVisible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
        };
      }}
    >
      <Typography variant="caption" component="div" color="text.secondary" fontWeight={600}>
        {rangeLabel(app, a)}
      </Typography>
      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.25 }}>
        {block && <BlockOutlined sx={{ fontSize: 16, flexShrink: 0 }} />}
        <Typography fontWeight={600} sx={{
          overflowWrap: 'anywhere', fontSize: compact ? 13 : 15,
          textDecoration: a.status === 'Cancelled' ? 'line-through' : 'none',
        }}>
          {entryName(app.data, a)}
        </Typography>
        {a.seriesId && <RepeatIcon aria-label="Recurring" sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }} />}
      </Stack>
      {!block && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere', fontSize: compact ? 12 : 14 }}>
          {appointmentTitle(app.data, a)}
        </Typography>
      )}
      {block && a.notes && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{a.notes}</Typography>
      )}
      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 0.75 }}>
        {!block && <StatusChip status={a.status} />}
        {!block && !compact && (
          <Typography variant="caption" color="text.secondary">{app.money(a.price)}</Typography>
        )}
        {conflicts.length > 0 && (
          <Stack direction="row" spacing={0.25} alignItems="center" sx={{ color: 'error.main' }}>
            <WarningAmberRounded sx={{ fontSize: 15 }} />
            <Typography variant="caption" fontWeight={600}>Overlap</Typography>
          </Stack>
        )}
        {outside && <Typography variant="caption" sx={{ color: 'warning.main' }}>Outside working hours</Typography>}
      </Stack>
    </ButtonBase>
  );
}

function DayView({ day, entries }) {
  const app = useApp();
  const hours = app.settings.workingHours[toDate(day).getDay()];
  const active = entries.filter(isActiveAppointment);

  // Build a chronological agenda containing appointments and the free time between them.
  const gaps = [];
  if (hours?.open) {
    let cursor = minutes(hours.start);
    const close = minutes(hours.end);
    const occupied = active.map(appointmentRange).sort((a, b) => a[0] - b[0]);
    occupied.forEach(([start, end]) => {
      if (start > cursor && cursor < close) {
        const gapEnd = Math.min(start, close);
        if (gapEnd - cursor >= 15) gaps.push({ start: cursor, end: gapEnd });
      }
      cursor = Math.max(cursor, end);
    });
    if (close - cursor >= 15) gaps.push({ start: cursor, end: close });
  }

  const timeline = [
    ...entries.map((a) => ({ kind: 'entry', start: appointmentRange(a)[0], a })),
    ...gaps.map((g) => ({ kind: 'gap', ...g })),
  ].sort((a, b) => a.start - b.start || (a.kind === 'entry' ? -1 : 1));

  const weekStart = startOfWeek(day);

  return (
    <Stack spacing={2}>
      <Box sx={{ display: { xs: 'grid', md: 'none' }, gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5 }}>
        {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => (
          <DaySelector key={d} day={d} selected={d === day} />
        ))}
      </Box>
      <Section
        title={longDate(day)}
        subtitle={hoursLabel(app, day)}
        action={
          <Button startIcon={<AddIcon />} onClick={() => app.open('appointmentForm', { date: day })}
            sx={{ flexShrink: 0 }}>Book</Button>
        }
      >
        {!timeline.length ? (
          <Empty
            title={hours?.open ? 'No appointments' : 'The salon is closed'}
            description="Book an appointment or block time for this day."
            action={<Button variant="outlined" onClick={() => app.open('blockForm', { date: day })}>Block time</Button>}
          />
        ) : (
          <Stack spacing={1}>
            {timeline.map((item) => (
              <Box key={item.kind === 'entry' ? item.a.id : `gap-${item.start}`}
                sx={{ display: 'grid', gridTemplateColumns: { xs: '62px minmax(0, 1fr)', sm: '88px minmax(0, 1fr)' }, gap: 1 }}>
                <Typography variant="caption" color="text.secondary" sx={{ pt: 1.5, fontWeight: 500 }}>
                  {item.kind === 'entry' && item.a.allDay ? 'All day' : formatMinute(app, item.start)}
                </Typography>
                {item.kind === 'entry' ? <EntryCard a={item.a} /> : (
                  <ButtonBase
                    onClick={() => app.open('appointmentForm', { date: day, time: timeFromMinutes(item.start) })}
                    aria-label={`Book available time from ${formatMinute(app, item.start)} to ${formatMinute(app, item.end)}`}
                    sx={{
                      minHeight: 48, px: 1.5, py: 1, borderRadius: '14px', border: 1,
                      borderStyle: 'dashed', borderColor: 'divider', justifyContent: 'space-between',
                      gap: 1, textAlign: 'left', color: 'text.secondary',
                      '&:hover': { bgcolor: 'soft.main', color: 'primary.main' },
                    }}>
                    <Typography variant="body2">Available until {formatMinute(app, item.end)}</Typography>
                    <AddIcon fontSize="small" />
                  </ButtonBase>
                )}
              </Box>
            ))}
          </Stack>
        )}
      </Section>
    </Stack>
  );
}

const DayNavigation = React.createContext(null);

function DaySelector({ day, selected }) {
  const app = useApp();
  const select = React.useContext(DayNavigation);
  const count = app.data.appointments.filter((a) => a.date === day && a.type !== 'block' && isActiveAppointment(a)).length;
  return (
    <ButtonBase
      onClick={() => select?.(day)}
      aria-label={longDate(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
      aria-pressed={selected}
      sx={{
        minHeight: 64, borderRadius: '14px', flexDirection: 'column', gap: 0.25,
        border: 1, borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: selected ? 'primary.main' : 'background.paper',
        color: selected ? 'primary.contrastText' : 'text.primary',
      }}>
      <Typography variant="caption" sx={{ fontSize: 11 }}>{DAYS[toDate(day).getDay()].slice(0, 3)}</Typography>
      <Typography fontWeight={600}>{toDate(day).getDate()}</Typography>
      <Box sx={{
        width: 5, height: 5, borderRadius: '50%',
        bgcolor: count ? (selected ? 'primary.contrastText' : 'primary.main') : 'transparent',
      }} />
    </ButtonBase>
  );
}

function WeekView({ days, byDay, onDay }) {
  const app = useApp();
  return (
    <Box sx={{
      display: 'grid',
      gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(7, minmax(0, 1fr))' },
      gap: { xs: 1.25, md: 1 },
    }}>
      {days.map((d) => {
        const entries = byDay.get(d) || [];
        const isToday = d === today();
        const closed = !app.settings.workingHours[toDate(d).getDay()]?.open;
        return (
          <Card key={d} sx={{
            minWidth: 0, minHeight: { md: 320 }, display: 'flex', flexDirection: 'column',
            borderColor: isToday ? 'primary.main' : 'divider',
            bgcolor: closed ? 'background.default' : 'background.paper',
          }}>
            <ButtonBase onClick={() => onDay(d)} aria-label={`Open ${longDate(d)}`}
              sx={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                flexDirection: { xs: 'row', md: 'column' }, gap: 0.25,
                p: 1.25, minHeight: 56, textAlign: 'left',
                bgcolor: isToday ? 'soft.main' : 'transparent',
              }}>
              <Typography fontWeight={600} color={isToday ? 'primary.main' : 'text.primary'}>
                <Box component="span" sx={{ display: { xs: 'inline', md: 'none' } }}>
                  {longDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}
                </Box>
                <Box component="span" sx={{ display: { xs: 'none', md: 'inline' } }}>
                  {DAYS[toDate(d).getDay()].slice(0, 3)} {toDate(d).getDate()}
                </Box>
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ textAlign: { md: 'center' } }}>
                {hoursLabel(app, d)}
              </Typography>
            </ButtonBase>
            <Stack spacing={1} sx={{ p: 1, flex: 1 }}>
              {entries.map((a) => <EntryCard key={a.id} a={a} compact />)}
              {!entries.length && (
                <Typography variant="body2" color="text.secondary" sx={{ px: 0.5, py: 0.5 }}>
                  {closed ? 'Closed' : 'No appointments'}
                </Typography>
              )}
            </Stack>
            <Button startIcon={<AddIcon />} onClick={() => app.open('appointmentForm', { date: d, time: defaultStart(app, d) })}
              aria-label={`Book appointment on ${longDate(d)}`} sx={{ m: 0.5, minHeight: 44 }}>
              Book
            </Button>
          </Card>
        );
      })}
    </Box>
  );
}

function MonthView({ selected, byDay, onSelect, onDay }) {
  const app = useApp();
  const first = startOfMonth(selected);
  const gridStart = startOfWeek(first);
  const month = selected.slice(0, 7);
  const last = addDays(addMonths(first, 1), -1);
  const cells = Array.from({ length: Math.ceil((diffDays(last, gridStart) + 1) / 7) * 7 }, (_, i) => addDays(gridStart, i));
  const selectedEntries = byDay.get(selected) || [];

  return (
    <Stack spacing={2}>
      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', bgcolor: 'soft.main' }}>
          {[1, 2, 3, 4, 5, 6, 0].map((i) => (
            <Typography key={i} variant="caption" align="center" fontWeight={600} sx={{ py: 1.25 }}>
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>{DAYS[i].slice(0, 2)}</Box>
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>{DAYS[i].slice(0, 3)}</Box>
            </Typography>
          ))}
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
          {cells.map((d) => {
            const entries = byDay.get(d) || [];
            const inMonth = d.slice(0, 7) === month;
            const isSelected = d === selected;
            const isToday = d === today();
            const closed = !app.settings.workingHours[toDate(d).getDay()]?.open;
            const overlap = entries.some((a) => findConflicts(app.data, a).length > 0);
            const appointments = entries.filter((a) => a.type !== 'block' && isActiveAppointment(a)).length;

            return (
              <ButtonBase
                key={d}
                onClick={() => onSelect(d)}
                onDoubleClick={() => onDay(d)}
                aria-pressed={isSelected}
                aria-label={`${longDate(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${appointments} appointment${appointments === 1 ? '' : 's'}${entries.some((a) => a.type === 'block') ? ', blocked time' : ''}`}
                sx={{
                  display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start',
                  minWidth: 0, minHeight: { xs: 64, sm: 100, md: 120 },
                  p: { xs: 0.4, sm: 0.75 }, gap: 0.5, textAlign: 'left',
                  borderRight: 1, borderBottom: 1, borderColor: 'divider',
                  bgcolor: isSelected ? 'soft.main' : closed ? 'background.default' : 'background.paper',
                  boxShadow: (theme) => isSelected ? `inset 0 0 0 2px ${theme.palette.primary.main}` : 'none',
                  opacity: inMonth ? 1 : 0.45,
                  '&:hover': { bgcolor: 'soft.main' },
                }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Box sx={{
                    width: { xs: 26, sm: 30 }, height: { xs: 26, sm: 30 }, borderRadius: '50%',
                    display: 'grid', placeItems: 'center', fontSize: { xs: 12, sm: 14 },
                    fontWeight: isToday || isSelected ? 700 : 500,
                    bgcolor: isToday ? 'primary.main' : 'transparent',
                    color: isToday ? 'primary.contrastText' : 'text.primary',
                  }}>
                    {toDate(d).getDate()}
                  </Box>
                  {overlap && <WarningAmberRounded sx={{ fontSize: 14, color: 'error.main', display: { xs: 'none', sm: 'block' } }} />}
                </Stack>

                <Stack direction="row" useFlexGap flexWrap="wrap" justifyContent="center" sx={{ display: { xs: 'flex', sm: 'none' }, gap: '3px' }}>
                  {entries.slice(0, 4).map((a) => (
                    <Box key={a.id} sx={(theme) => ({
                      width: 6, height: 6, borderRadius: '50%',
                      bgcolor: overlap ? theme.palette.error.main : statusColor(theme, a),
                    })} />
                  ))}
                </Stack>
                {entries.length > 0 && (
                  <Typography align="center" sx={{ display: { xs: 'block', sm: 'none' }, fontSize: 10, lineHeight: 1.2, color: 'text.secondary' }}>
                    {entries.length}
                  </Typography>
                )}

                <Stack spacing={0.4} sx={{ display: { xs: 'none', sm: 'flex' }, minWidth: 0 }}>
                  {entries.slice(0, 3).map((a) => (
                    <Box key={a.id} sx={(theme) => ({
                      px: 0.6, py: 0.25, borderRadius: 1, fontSize: 11, lineHeight: 1.35,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      bgcolor: alpha(statusColor(theme, a), 0.15),
                      color: 'text.primary',
                      textDecoration: isActiveAppointment(a) ? 'none' : 'line-through',
                    })}>
                      {a.allDay ? '' : `${app.time(a.time)} `}{entryName(app.data, a)}
                    </Box>
                  ))}
                  {entries.length > 3 && (
                    <Typography variant="caption" color="text.secondary">+{entries.length - 3} more</Typography>
                  )}
                </Stack>
              </ButtonBase>
            );
          })}
        </Box>
      </Card>

      <Section
        title={longDate(selected)}
        subtitle={hoursLabel(app, selected)}
        action={<Button onClick={() => onDay(selected)} sx={{ flexShrink: 0 }}>Open day</Button>}
      >
        <Stack spacing={1}>
          {selectedEntries.map((a) => <EntryCard key={a.id} a={a} />)}
          {!selectedEntries.length && <Typography color="text.secondary" variant="body2">No appointments or blocked time on this day.</Typography>}
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ pt: 0.5 }}>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => app.open('appointmentForm', { date: selected })}>
              Book appointment
            </Button>
            <Button variant="outlined" startIcon={<BlockOutlined />} onClick={() => app.open('blockForm', { date: selected })}>
              Block time
            </Button>
          </Stack>
        </Stack>
      </Section>
    </Stack>
  );
}

export default function Calendar() {
  const app = useApp();
  const paramDate = app.params?.date;
  const paramView = app.params?.view;
  const [selected, setSelected] = useState(() => validDate(paramDate) ? paramDate : today());
  const [view, setView] = useState(() => ['day', 'week', 'month'].includes(paramView) ? paramView : 'day');
  const [showInactive, setShowInactive] = useState(true);
  const [hoursOpen, setHoursOpen] = useState(false);

  useEffect(() => {
    if (validDate(paramDate)) setSelected(paramDate);
  }, [paramDate]);

  useEffect(() => {
    if (['day', 'week', 'month'].includes(paramView)) setView(paramView);
  }, [paramView]);

  const days = useMemo(() => {
    if (view === 'day') return [selected];
    if (view === 'week') {
      const start = startOfWeek(selected);
      return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    }
    const start = startOfMonth(selected);
    const end = addMonths(start, 1);
    const result = [];
    for (let d = start; d < end; d = addDays(d, 1)) result.push(d);
    return result;
  }, [selected, view]);

  const byDay = useMemo(() => {
    const map = new Map();
    sortAppointments(app.data.appointments)
      .filter((a) => showInactive || isActiveAppointment(a))
      .forEach((a) => {
        if (!map.has(a.date)) map.set(a.date, []);
        map.get(a.date).push(a);
      });
    return map;
  }, [app.data.appointments, showInactive]);

  const visible = days.flatMap((d) => byDay.get(d) || []);
  const appointments = visible.filter((a) => a.type !== 'block');
  const activeAppointments = appointments.filter(isActiveAppointment);
  const overlaps = visible.filter((a) => findConflicts(app.data, a).length > 0);

  const move = (direction) => {
    setSelected((d) => {
      if (view === 'month') return addMonths(d, direction);
      return addDays(d, direction * (view === 'week' ? 7 : 1));
    });
  };

  const openDay = (d) => {
    setSelected(d);
    setView('day');
  };

  const title = view === 'month'
    ? longDate(selected, { month: 'long', year: 'numeric' })
    : view === 'week'
      ? `${longDate(days[0], { month: 'short', day: 'numeric' })} – ${longDate(days[6], { month: 'short', day: 'numeric', year: 'numeric' })}`
      : app.date(selected);

  return (
    <DayNavigation.Provider value={setSelected}>
      <Box sx={{ minWidth: 0 }}>
        <PageHeader
          title="Calendar"
          subtitle="Appointments, personal time, and working hours"
          actions={
            <>
              <Button variant="outlined" startIcon={<ScheduleOutlined />} onClick={() => setHoursOpen(true)}>Working hours</Button>
              <Button variant="outlined" startIcon={<BlockOutlined />} onClick={() => app.open('blockForm', { date: selected })}>Block time</Button>
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => app.open('appointmentForm', { date: selected })}>
                New appointment
              </Button>
            </>
          }
        />

        <Card sx={{ p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Stack spacing={1.5}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={1.5}>
              <Typography variant="h5" component="h2" sx={{ fontSize: { xs: 22, sm: 26 } }}>{title}</Typography>
              <ToggleButtonGroup exclusive fullWidth={false} value={view} onChange={(_, v) => v && setView(v)}
                aria-label="Calendar view" color="primary" sx={{ display: 'flex' }}>
                {['day', 'week', 'month'].map((v) => (
                  <ToggleButton key={v} value={v} sx={{ flex: 1, minWidth: 72, minHeight: 44, textTransform: 'none', px: 2 }}>
                    {v[0].toUpperCase() + v.slice(1)}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <IconButton aria-label={`Previous ${view}`} onClick={() => move(-1)}
                sx={{ border: 1, borderColor: 'divider', width: 44, height: 44 }}><ChevronLeft /></IconButton>
              <Button variant="outlined" onClick={() => setSelected(today())} sx={{ minHeight: 44 }}>Today</Button>
              <IconButton aria-label={`Next ${view}`} onClick={() => move(1)}
                sx={{ border: 1, borderColor: 'divider', width: 44, height: 44 }}><ChevronRight /></IconButton>
              <TextField type="date" label="Go to date" value={selected}
                onChange={(e) => { if (validDate(e.target.value)) setSelected(e.target.value); }}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: { xs: '100%', sm: 180 }, order: { xs: 3, sm: 0 } }} />
              <Box sx={{ flex: 1 }} />
              <FormControlLabel sx={{ m: 0 }} control={<Switch checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />}
                label={<Typography variant="body2">Show cancelled and no-shows</Typography>} />
            </Stack>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Chip label={`${activeAppointments.length} appointment${activeAppointments.length === 1 ? '' : 's'}`} />
              <Chip variant="outlined" label={`Estimated ${app.money(sum(activeAppointments, (a) => num(a.price)))}`} />
              {visible.some((a) => a.type === 'block') && (
                <Chip variant="outlined" icon={<BlockOutlined />} label={`${visible.filter((a) => a.type === 'block').length} blocked`} />
              )}
            </Stack>
          </Stack>
        </Card>

        {overlaps.length > 0 && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {overlaps.length} entries in this {view} overlap. Open a highlighted entry to review the conflict.
          </Alert>
        )}

        {view === 'day' && <DayView day={selected} entries={byDay.get(selected) || []} />}
        {view === 'week' && <WeekView days={days} byDay={byDay} onDay={openDay} />}
        {view === 'month' && <MonthView selected={selected} byDay={byDay} onSelect={setSelected} onDay={openDay} />}

        {hoursOpen && <WorkingHoursDialog onClose={() => setHoursOpen(false)} />}
      </Box>
    </DayNavigation.Provider>
  );
}
