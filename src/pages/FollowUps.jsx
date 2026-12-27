import React, { useState } from 'react';
import { Box, Button, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useApp } from '../context.jsx';
import { PageHeader, Section, Empty, ClientAvatar, ContactButtons, SearchField } from '../components/common.jsx';
import { upcomingBirthdays, clientStats } from '../lib/domain.js';
import { today, diffDays } from '../lib/utils.js';

export default function FollowUps() {
  const { data, settings, go, open, date } = useApp();
  const [range, setRange] = useState('366');
  const [days, setDays] = useState('60');
  const [search, setSearch] = useState('');
  const t = today();

  const matches = (c) => c.name.toLowerCase().includes(search.toLowerCase());
  const birthdays = upcomingBirthdays(data, Number(range)).filter((b) => matches(b.client));
  const inactive = data.clients
    .map((client) => ({ client, ...clientStats(data, client.id) }))
    .filter((x) => x.lastVisit && diffDays(t, x.lastVisit) >= Number(days) && matches(x.client))
    .sort((a, b) => a.lastVisit.localeCompare(b.lastVisit));

  return (
    <>
      <PageHeader title="Client care" subtitle="Celebrate birthdays and stay in touch with your clients." />
      <SearchField value={search} onChange={setSearch} placeholder="Search clients" sx={{ mb: 2.5, maxWidth: 480 }} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'repeat(2, minmax(0,1fr))' }, gap: 2.5, alignItems: 'start' }}>
        <Section title="Birthdays" action={
          <TextField select size="small" value={range} onChange={(e) => setRange(e.target.value)} sx={{ width: 150 }} aria-label="Birthday range">
            <MenuItem value="7">This week</MenuItem>
            <MenuItem value="31">Next 30 days</MenuItem>
            <MenuItem value="366">All birthdays</MenuItem>
          </TextField>
        }>
          {birthdays.length ? (
            <Stack divider={<Box sx={{ borderBottom: 1, borderColor: 'divider' }} />} spacing={1.5}>
              {birthdays.map(({ client, date: birthday, days: remaining }) => (
                <Box key={client.id}>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
                    <ClientAvatar client={client} />
                    <Box sx={{ flex: 1, cursor: 'pointer', minWidth: 0 }} onClick={() => go('client', { id: client.id })}>
                      <Typography fontWeight={600}>{client.name}</Typography>
                      <Typography variant="body2" color="text.secondary">{date(birthday)}</Typography>
                    </Box>
                    {remaining < 7 && <Chip size="small" color="primary" variant="outlined" label={remaining === 0 ? 'Today' : `In ${remaining} day${remaining === 1 ? '' : 's'}`} />}
                  </Stack>
                  <ContactButtons client={client}
                    subject={`Happy birthday from ${settings.businessName}`}
                    message={`${remaining === 0 ? 'Happy birthday' : 'Wishing you a very happy birthday'}, ${client.name.split(' ')[0]}! Wishing you a wonderful day filled with love. With love, ${settings.businessName}`} />
                </Box>
              ))}
            </Stack>
          ) : <Empty title="No birthdays found" description="Add birthdays to client profiles to see them here." />}
        </Section>

        <Section title={`Not seen in ${days}+ days`} action={
          <TextField select size="small" value={days} onChange={(e) => setDays(e.target.value)} sx={{ width: 130 }} aria-label="Inactive period">
            <MenuItem value="30">30+ days</MenuItem>
            <MenuItem value="60">60+ days</MenuItem>
            <MenuItem value="90">90+ days</MenuItem>
            <MenuItem value="120">120+ days</MenuItem>
          </TextField>
        }>
          {inactive.length ? (
            <Stack divider={<Box sx={{ borderBottom: 1, borderColor: 'divider' }} />} spacing={1.5}>
              {inactive.map(({ client, lastVisit }) => {
                const booked = data.appointments.some((a) => a.clientId === client.id && a.date >= t && ['Booked', 'Confirmed'].includes(a.status));
                return (
                  <Box key={client.id}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
                      <ClientAvatar client={client} />
                      <Box sx={{ flex: 1, cursor: 'pointer', minWidth: 0 }} onClick={() => go('client', { id: client.id })}>
                        <Typography fontWeight={600}>{client.name}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          Last visit {date(lastVisit)} · {diffDays(t, lastVisit)} days ago
                        </Typography>
                      </Box>
                      {booked && <Chip size="small" label="Rebooked" color="success" variant="outlined" />}
                    </Stack>
                    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                      <ContactButtons compact client={client}
                        subject={`We miss you at ${settings.businessName}`}
                        message={`Hi ${client.name.split(' ')[0]}, it's been a little while since your last visit to ${settings.businessName}. We'd love to see you again! Would you like to book your next appointment?`} />
                      <Button size="small" variant="outlined" onClick={() => open('appointmentForm', { clientId: client.id })}>Book appointment</Button>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          ) : <Empty title="Everyone is up to date" description={`Clients whose last visit was ${days} or more days ago will appear here.`} />}
        </Section>
      </Box>
    </>
  );
}
