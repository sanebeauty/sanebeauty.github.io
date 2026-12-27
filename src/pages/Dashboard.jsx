import React from 'react';
import { Box, Button, Chip, LinearProgress, Stack, Typography } from '@mui/material';
import EventOutlined from '@mui/icons-material/EventOutlined';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import ContentCutOutlined from '@mui/icons-material/ContentCutOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import TrendingUp from '@mui/icons-material/TrendingUp';
import TrendingDown from '@mui/icons-material/TrendingDown';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import CakeOutlined from '@mui/icons-material/CakeOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import ChevronRight from '@mui/icons-material/ChevronRight';
import { useApp } from '../context.jsx';
import { Section, StatCard, Empty, ClientAvatar, StatusChip } from '../components/common.jsx';
import { today, startOfMonth, endOfMonth, addDays, sum, toDate, num, diffDays } from '../lib/utils.js';
import {
  sortAppointments, clientName, appointmentTitle, isLowStock, productName,
  upcomingBirthdays, clientStats,
} from '../lib/domain.js';
import { ContactButtons } from '../components/common.jsx';

export function AppointmentRow({ appointment: a, showDate = false }) {
  const { data, open, time, date } = useApp();
  const client = data.clients.find((c) => c.id === a.clientId);
  return (
    <Stack
      direction="row" spacing={1.5} alignItems="center"
      role="button" tabIndex={0}
      onClick={() => open('appointmentView', { id: a.id })}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open('appointmentView', { id: a.id }); } }}
      sx={{
        p: 1.25, mx: -0.5, borderRadius: '16px', cursor: 'pointer',
        transition: 'background .2s', '&:hover': { bgcolor: 'soft.main' },
        '& + &': { borderTop: 1, borderColor: 'divider' },
      }}
    >
      <Box sx={{
        minWidth: { xs: 68, sm: 80 }, px: 1, py: .75, borderRadius: '12px',
        bgcolor: 'soft.main', textAlign: 'center', flexShrink: 0,
      }}>
        {showDate && <Typography variant="caption" color="text.secondary" component="div">{toDate(a.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</Typography>}
        <Typography variant="body2" fontWeight={700} color="primary.main">{a.allDay ? 'All day' : time(a.time)}</Typography>
      </Box>
      <Box sx={{ display: { xs: 'none', sm: 'block' } }}><ClientAvatar client={client} size={38} /></Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" fontWeight={600} noWrap>{a.type === 'block' ? a.title : clientName(data, a.clientId)}</Typography>
        <Typography variant="caption" color="text.secondary" component="div" noWrap>
          {a.type === 'block' ? 'Blocked time' : appointmentTitle(data, a)}
        </Typography>
      </Box>
      {a.type !== 'block' && <Box sx={{ flexShrink: 0 }}><StatusChip status={a.status} /></Box>}
      <ChevronRight fontSize="small" sx={{ color: 'text.secondary' }} />
    </Stack>
  );
}

export default function Dashboard() {
  const { data, settings, user, go, open, money, date, time } = useApp();
  const t = today();
  const start = startOfMonth(t);
  const end = endOfMonth(t);
  const appointments = sortAppointments(data.appointments.filter((a) => a.type !== 'block'));
  const todays = appointments.filter((a) => a.date === t);
  const weekEnd = addDays(t, 6);
  const week = appointments.filter((a) =>
    a.date > t && a.date <= weekEnd && !['Cancelled', 'No-Show', 'Completed'].includes(a.status));
  const income = sum(data.payments.filter((p) => p.date >= start && p.date <= end), (p) => p.amount);
  const expenses = sum(data.expenses.filter((e) => e.date >= start && e.date <= end), (e) => e.amount);
  const profit = income - expenses;
  const low = data.products.filter(isLowStock);
  const birthdays = upcomingBirthdays(data, 7);
  const inactive = data.clients.filter((c) => {
    const last = clientStats(data, c.id).lastVisit;
    return last && diffDays(t, last) >= 60;
  });
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = (settings.ownerName || user?.name || '').split(' ')[0];

  const actions = [
    { label: 'New booking', icon: <EventOutlined />, onClick: () => open('appointmentForm') },
    { label: 'New Client', icon: <PersonAddAltOutlined />, onClick: () => open('clientForm') },
    { label: 'Log Service', icon: <ContentCutOutlined />, onClick: () => open('recordForm') },
    { label: 'Add Expense', icon: <ReceiptLongOutlined />, onClick: () => open('expenseForm') },
  ];

  const activeToday = todays.filter((a) => !['Cancelled', 'No-Show'].includes(a.status));
  const completedToday = activeToday.filter((a) => a.status === 'Completed').length;
  const next = [...todays, ...week].find((a) => ['Booked', 'Confirmed'].includes(a.status));

  const setup = [
    { label: 'Add your first client', done: data.clients.length > 0, action: () => open('clientForm') },
    { label: 'Book an appointment', done: data.appointments.some((a) => a.type !== 'block'), action: () => open('appointmentForm') },
    { label: 'Add inventory products', done: data.products.length > 0, action: () => open('productForm') },
    { label: 'Review business settings', done: Boolean(settings.phone || settings.address), action: () => go('settings') },
  ];
  const setupDone = setup.filter((x) => x.done).length;

  return (
    <Stack spacing={{ xs: 2.5, md: 3 }}>
      <Box sx={{
        position: 'relative', overflow: 'hidden', borderRadius: { xs: '20px', sm: '24px' },
        p: { xs: 2.5, sm: 3.5, lg: 4 },
        background: 'linear-gradient(120deg, #3D2C26 0%, #52382F 58%, #6B483A 100%)',
        color: '#FFF8F1',
        boxShadow: '0 12px 32px rgba(61,44,38,.12)',
      }}>
        <Box aria-hidden="true" sx={{
          position: 'absolute', width: 340, height: 340, borderRadius: '50%',
          border: '1px solid rgba(239,207,181,.16)', right: { xs: -170, md: -80 }, top: -150,
          boxShadow: '0 0 0 40px rgba(239,207,181,.035), 0 0 0 80px rgba(239,207,181,.025)',
          pointerEvents: 'none',
        }} />
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', md: 'center' }} spacing={3} sx={{ position: 'relative' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" sx={{ letterSpacing: '.14em', color: '#E8C6AC', fontSize: 11 }}>
              {toDate(t).toLocaleDateString('en-US', { weekday: 'long' })} · {date(t)}
            </Typography>
            <Typography variant="h3" component="h1" sx={{ fontSize: { xs: 30, sm: 38, lg: 42 }, lineHeight: 1.15, mt: .5 }}>
              {greeting}{name ? `, ${name}` : ''}
            </Typography>
            <Typography sx={{ mt: 1.25, color: '#E8D9CF', maxWidth: 540, fontSize: { xs: 14, sm: 15 } }}>
              {todays.length
                ? `You have ${todays.length} appointment${todays.length === 1 ? '' : 's'} today. Let’s make each visit special.`
                : 'Your day is open. Enjoy a little time for yourself or welcome a new client.'}
            </Typography>
            {activeToday.length > 0 && (
              <Box sx={{ mt: 2.5, maxWidth: 360 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: .75 }}>
                  <Typography variant="caption" sx={{ color: '#E8D9CF' }}>Today’s progress</Typography>
                  <Typography variant="caption" sx={{ color: '#E8D9CF' }}>{completedToday} of {activeToday.length} completed</Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={completedToday / activeToday.length * 100}
                  aria-label="Today’s completed appointments"
                  sx={{ height: 5, borderRadius: 5, bgcolor: 'rgba(255,255,255,.15)', '& .MuiLinearProgress-bar': { bgcolor: '#E8C6AC', borderRadius: 5 } }}
                />
              </Box>
            )}
          </Box>

          <Box sx={{
            p: 2, borderRadius: '16px', minWidth: { md: 260 }, maxWidth: { md: 320 },
            bgcolor: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.14)',
            backdropFilter: 'blur(8px)',
          }}>
            <Typography variant="caption" sx={{ color: '#E8C6AC', textTransform: 'uppercase', letterSpacing: '.12em', fontSize: 10.5 }}>
              {next ? 'Next appointment' : 'Your schedule'}
            </Typography>
            {next ? (
              <>
                <Typography sx={{ fontFamily: '"Playfair Display", serif', fontSize: 21, mt: .5, overflowWrap: 'anywhere' }}>
                  {clientName(data, next.clientId)}
                </Typography>
                <Typography variant="body2" sx={{ color: '#E8D9CF', mt: .25 }}>
                  {next.date === t ? 'Today' : date(next.date)} · {time(next.time)}
                </Typography>
                <Typography variant="body2" noWrap sx={{ color: '#E8D9CF' }}>{appointmentTitle(data, next)}</Typography>
                <Button size="small" onClick={() => open('appointmentView', { id: next.id })} endIcon={<ChevronRight />}
                  sx={{ mt: 1, px: 0, minHeight: 32, color: '#FFF8F1', '&:hover': { bgcolor: 'transparent', color: '#E8C6AC' } }}>
                  View appointment
                </Button>
              </>
            ) : (
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2} sx={{ mt: .5 }}>
                <Typography variant="body2" sx={{ color: '#FFF8F1' }}>No upcoming appointments this week</Typography>
                <Button size="small" onClick={() => go('calendar')} sx={{ color: '#3D2C26', bgcolor: '#F0D6C2', flexShrink: 0, '&:hover': { bgcolor: '#FFE5D2' } }}>
                  Calendar
                </Button>
              </Stack>
            )}
          </Box>
        </Stack>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: { xs: 1.25, sm: 1.5 } }}>
        {actions.map((a, i) => (
          <Button
            key={a.label} onClick={a.onClick}
            variant="outlined"
            sx={{
              minHeight: { xs: 60, sm: 72 }, justifyContent: 'flex-start', gap: { xs: 1, sm: 1.25 },
              px: { xs: 1.25, sm: 1.75 }, py: 1.25, textAlign: 'left',
              borderColor: i === 0 ? 'primary.main' : 'divider',
              bgcolor: i === 0 ? 'primary.main' : 'background.paper',
              color: i === 0 ? 'primary.contrastText' : 'text.primary',
              '&:hover': {
                borderColor: 'primary.main',
                bgcolor: i === 0 ? 'primary.dark' : 'soft.main',
              },
            }}
          >
            <Box sx={{
              width: { xs: 30, sm: 40 }, height: { xs: 30, sm: 40 }, borderRadius: '11px',
              display: 'grid', placeItems: 'center', flexShrink: 0,
              bgcolor: i === 0 ? 'rgba(255,255,255,.16)' : 'soft.main',
              color: i === 0 ? 'inherit' : 'primary.main',
              '& svg': { fontSize: 20 },
            }}>
              {a.icon}
            </Box>
            <Box component="span" sx={{ fontSize: { xs: 12.5, sm: 14 }, lineHeight: 1.25 }}>{a.label}</Box>
          </Button>
        ))}
      </Box>

      {setupDone < setup.length && (
        <Section title="Set up your salon" subtitle={`${setupDone} of ${setup.length} steps completed`}>
          <LinearProgress variant="determinate" value={setupDone / setup.length * 100} aria-label="Salon setup progress" sx={{ height: 5, borderRadius: 5, mb: 2 }} />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))', lg: 'repeat(4, minmax(0,1fr))' }, gap: 1 }}>
            {setup.map((step, i) => (
              <Button
                key={step.label}
                onClick={step.action}
                color="inherit"
                sx={{
                  justifyContent: 'flex-start', textAlign: 'left', gap: 1.25,
                  border: 1, borderColor: 'divider', minHeight: 52, px: 1.5,
                  color: step.done ? 'text.secondary' : 'text.primary',
                }}
              >
                <Box sx={{
                  width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                  display: 'grid', placeItems: 'center', fontSize: 12,
                  bgcolor: step.done ? 'success.main' : 'soft.main',
                  color: step.done ? 'success.contrastText' : 'primary.main',
                }}>
                  {step.done ? '✓' : i + 1}
                </Box>
                <Box component="span" sx={{ fontSize: 13, textDecoration: step.done ? 'line-through' : 'none' }}>{step.label}</Box>
              </Button>
            ))}
          </Box>
        </Section>
      )}

      <Box>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Typography variant="h6">{toDate(t).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} at a glance</Typography>
          <Button size="small" onClick={() => go('reports')}>View reports</Button>
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 1.5 }}>
          <StatCard label="Total income" value={money(income)} icon={<TrendingUp fontSize="small" />} onClick={() => go('finances')} />
          <StatCard label="Total expenses" value={money(expenses)} icon={<TrendingDown fontSize="small" />} onClick={() => go('finances')} />
          <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
            <StatCard
              label={profit >= 0 ? 'Net profit' : 'Net loss'} value={money(profit)}
              color={profit >= 0 ? 'success.main' : 'error.main'}
              icon={<AccountBalanceWalletOutlined fontSize="small" />} onClick={() => go('reports')}
            />
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.6fr) minmax(0,1fr)' }, gap: 2.5, alignItems: 'start' }}>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Section title="Today’s appointments" action={<Button size="small" onClick={() => go('calendar', { date: t })}>Calendar</Button>}>
            {todays.length ? todays.map((a) => <AppointmentRow key={a.id} appointment={a} />) : (
              <Empty title="No appointments today" description="Book an appointment to add it to your schedule." action={<Button variant="outlined" onClick={() => open('appointmentForm')}>New appointment</Button>} />
            )}
          </Section>
          <Section title="Coming up this week" subtitle="The next six days">
            {week.length ? week.map((a) => <AppointmentRow key={a.id} appointment={a} showDate />) : (
              <Empty title="No upcoming appointments" description="Your upcoming appointments for the week will appear here." />
            )}
          </Section>
        </Stack>

        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Section title="Low-stock alerts" action={<Button size="small" onClick={() => go('inventory', { filter: 'low' })}>View all</Button>}>
            {low.length ? (
              <Stack spacing={2}>
                {low.slice(0, 5).map((p) => (
                  <Box key={p.id} role="button" tabIndex={0} onClick={() => open('productView', { id: p.id })}
                    onKeyDown={(e) => e.key === 'Enter' && open('productView', { id: p.id })} sx={{ cursor: 'pointer' }}>
                    <Stack direction="row" justifyContent="space-between" spacing={1} sx={{ mb: 0.75 }}>
                      <Typography variant="body2" fontWeight={600}>{productName(p)}</Typography>
                      <Chip size="small" color="warning" variant="outlined" label={`${num(p.quantity)} left`} />
                    </Stack>
                    <LinearProgress variant="determinate" color="warning"
                      value={num(p.minStock) > 0 ? Math.min(100, num(p.quantity) / num(p.minStock) * 100) : 0}
                      sx={{ height: 5, borderRadius: 5 }} />
                  </Box>
                ))}
              </Stack>
            ) : <Empty icon={<Inventory2Outlined />} title={data.products.length ? 'Stock looks good' : 'No products added yet'} description={data.products.length ? 'All products are above their minimum stock levels.' : 'Add your products to keep track of stock and receive low-stock alerts.'} action={!data.products.length && <Button size="small" variant="outlined" onClick={() => open('productForm')}>Add product</Button>} />}
          </Section>

          <Section title="Birthdays this week" action={<Button size="small" onClick={() => go('followups')}>View all</Button>}>
            {birthdays.length ? (
              <Stack spacing={1.5}>
                {birthdays.map(({ client, days, date: birthday }) => (
                  <Stack key={client.id} direction="row" spacing={1.25} alignItems="center" useFlexGap flexWrap="wrap">
                    <ClientAvatar client={client} size={38} />
                    <Box sx={{ flex: 1, minWidth: 100, cursor: 'pointer' }} onClick={() => go('client', { id: client.id })}>
                      <Typography variant="body2" fontWeight={600}>{client.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : date(birthday)}</Typography>
                    </Box>
                    <ContactButtons compact client={client}
                      subject={`Happy birthday from ${settings.businessName}`}
                      message={`Happy birthday, ${client.name.split(' ')[0]}! Wishing you a wonderful day. With love, ${settings.businessName}`} />
                  </Stack>
                ))}
              </Stack>
            ) : <Empty icon={<CakeOutlined />} title="No birthdays this week" />}
          </Section>

          {inactive.length > 0 && (
            <Section title="Time to reconnect">
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {inactive.length} client{inactive.length === 1 ? ' has' : 's have'} not visited in 60 days or more.
              </Typography>
              <Button variant="outlined" fullWidth onClick={() => go('followups')}>View clients to rebook</Button>
            </Section>
          )}
        </Stack>
      </Box>
    </Stack>
  );
}
