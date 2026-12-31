import React, { useMemo, useState } from 'react';
import {
  Box, Button, Chip, IconButton, ListItemButton, MenuItem, Stack, Tabs, Tab, TextField, Typography,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import ArrowBack from '@mui/icons-material/ArrowBack';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import EventOutlined from '@mui/icons-material/EventOutlined';
import History from '@mui/icons-material/History';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import TrendingUp from '@mui/icons-material/TrendingUp';
import { useApp } from '../context.jsx';
import {
  PageHeader, Section, StatCard, Empty, Grid, SearchField, ClientAvatar, ContactButtons,
  Detail, EntityForm, StatusChip,
} from '../components/common.jsx';
import {
  Fold, PhotoGallery, SafetyWarnings, PATCH_FIELDS, CONSENT_FIELDS, allTags, matchClient, sortClients, panelSx,
} from '../components/clients/shared.jsx';
import { confirmDeleteRecord } from '../components/clients/RecordDetailsView.jsx';
import {
  appointmentTitle, clientStats, deleteClient, recordTitle, recordTotal, saveClient,
  sortAppointments, sortRecordsDesc,
} from '../lib/domain.js';
import { sortInvoicesDesc } from '../lib/invoices.js';
import { InvoiceList } from './Invoices.jsx';
import { contactLinks, formatDuration, today, uid } from '../lib/utils.js';

const display = (v) => (v === 0 ? '0' : v || '');

function ClientFinder() {
  const app = useApp();
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState('lastVisit');
  const clients = useMemo(() => {
    const stats = new Map(app.data.clients.map((c) => [c.id, clientStats(app.data, c.id)]));
    return sortClients(
      app.data,
      app.data.clients.filter((c) => matchClient(c, query) && (!tag || (c.tags || []).includes(tag))),
      sort,
      (id) => stats.get(id),
    );
  }, [app.data, query, tag, sort]);

  return (
    <Fold title="Find another client">
      <Stack spacing={1.5}>
        <SearchField value={query} onChange={setQuery} placeholder="Search name, phone or email" />
        <Grid columns={2}>
          <TextField select label="Filter by tag" value={tag} onChange={(e) => setTag(e.target.value)}>
            <MenuItem value="">All tags</MenuItem>
            {allTags(app.data).map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
          </TextField>
          <TextField select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
            <MenuItem value="lastVisit">Last visit (newest first)</MenuItem>
            <MenuItem value="name">Name (A–Z)</MenuItem>
          </TextField>
        </Grid>
        <Box sx={{ maxHeight: 300, overflowY: 'auto' }}>
          {clients.map((c) => (
            <ListItemButton key={c.id} onClick={() => app.go('client', { id: c.id })} sx={{ gap: 1.5, minHeight: 52 }}>
              <ClientAvatar client={c} size={34} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" fontWeight={600}>{c.name}</Typography>
                <Typography variant="caption" color="text.secondary">{c.phone || c.email}</Typography>
              </Box>
            </ListItemButton>
          ))}
          {!clients.length && <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>No matching clients.</Typography>}
        </Box>
      </Stack>
    </Fold>
  );
}

export default function ClientProfile() {
  const app = useApp();
  return <Profile key={app.params.id} id={app.params.id} />;
}

function Profile({ id }) {
  const app = useApp();
  const { data } = app;
  const [tab, setTab] = useState('history');
  const [editor, setEditor] = useState(null);
  const client = data.clients.find((c) => c.id === id);

  if (!client) {
    return (
      <Section>
        <Empty title="Client not found" description="This client may have been deleted."
          action={<Button variant="contained" onClick={() => app.go('clients')}>Back to clients</Button>} />
      </Section>
    );
  }

  const stats = clientStats(data, id);
  const hair = data.hair_profiles.find((h) => h.clientId === id) || {};
  const records = sortRecordsDesc(data.service_records.filter((r) => r.clientId === id));
  const patches = [...data.patch_tests.filter((p) => p.clientId === id)].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const consents = [...(client.consents || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const photos = data.photos.filter((p) => p.clientId === id);
  const invoices = sortInvoicesDesc(data.invoices.filter((i) => i.clientId === id));
  const appointments = sortAppointments(data.appointments.filter((a) => a.clientId === id && a.type !== 'block'));
  const isUpcoming = (a) => a.date >= today() && ['Booked', 'Confirmed'].includes(a.status);
  const upcoming = appointments.filter(isUpcoming);
  const past = appointments.filter((a) => !isUpcoming(a)).reverse();
  const links = contactLinks(client);
  const demo = client.demo ? { demo: true } : {};

  const removeClient = async () => {
    const ok = await app.remove((tx) => deleteClient(tx, id), {
      title: `Delete ${client.name}?`,
      message: 'This will delete the client and all of their appointments, service records, photos, invoices and payments. You can undo this action immediately afterward.',
      success: 'Client deleted',
    });
    if (ok) app.go('clients');
  };

  const deletePatch = async (p) => {
    const ok = await app.remove((tx) => tx.delete('patch_tests', p.id), {
      title: 'Delete patch test?',
      message: `The patch test for ${p.product} will be deleted.`,
      success: 'Patch test deleted',
    });
    if (ok) setEditor(null);
    return ok;
  };

  const deleteConsent = async (c) => {
    const ok = await app.remove((tx) => {
      const current = tx.get('clients', id);
      if (!current) throw new Error('This client no longer exists.');
      saveClient(tx, { ...current, consents: (current.consents || []).filter((x) => x.id !== c.id) });
    }, {
      title: 'Delete consent?',
      message: 'This consent or waiver note will be deleted.',
      success: 'Consent deleted',
    });
    if (ok) setEditor(null);
    return ok;
  };

  const saveEditor = async (values) => {
    const result = await app.run((tx) => {
      const current = tx.get('clients', id);
      if (!current) throw new Error('This client no longer exists.');
      if (editor.kind === 'patch') {
        if (editor.existing && !tx.get('patch_tests', values.id)) throw new Error('This patch test no longer exists.');
        return tx.put('patch_tests', {
          ...values, id: values.id || uid(), clientId: id, product: values.product.trim(), ...demo,
        });
      }
      const list = current.consents || [];
      if (editor.existing && !list.some((c) => c.id === values.id)) throw new Error('This consent no longer exists.');
      const consent = {
        ...values, id: values.id || uid(), type: values.type.trim(), note: values.note.trim(),
      };
      return saveClient(tx, {
        ...current,
        consents: editor.existing ? list.map((c) => (c.id === consent.id ? consent : c)) : [...list, consent],
      });
    }, { message: editor.kind === 'patch' ? 'Patch test saved' : 'Consent saved', throwError: true });
    if (result) setEditor(null);
  };

  const addPhoto = (photo) => app.run((tx) => {
    if (!tx.get('clients', id)) throw new Error('This client no longer exists.');
    return tx.put('photos', { ...photo, clientId: id, recordId: '', ...demo });
  }, { message: 'Photo added' });

  const deletePhoto = (photo) => app.remove((tx) => tx.delete('photos', photo.id), {
    title: 'Delete this photo?',
    message: 'This photo will be removed from the client’s gallery.',
    success: 'Photo deleted',
  });

  const appointmentRow = (a) => {
    const linked = data.service_records.find((r) => r.appointmentId === a.id);
    return (
      <Box key={a.id} sx={panelSx}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
          <Box component="button" type="button" onClick={() => app.open('appointmentView', { id: a.id })}
            sx={{ p: 0, border: 0, bgcolor: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', flex: 1, minWidth: 0, font: 'inherit' }}>
            <Typography fontWeight={600}>{appointmentTitle(data, a)}</Typography>
            <Typography variant="body2" color="text.secondary">
              {app.date(a.date)} · {app.time(a.time)} · {formatDuration(a.duration)}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {app.money(a.price)}{Number(a.deposit) > 0 ? ` · Deposit ${app.money(a.deposit)}` : ''}
            </Typography>
          </Box>
          <StatusChip status={a.status} />
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
          <Button size="small" onClick={() => app.open('appointmentView', { id: a.id })}>View appointment</Button>
          {linked ? (
            <Button size="small" onClick={() => app.open('recordView', { id: linked.id })}>View service record</Button>
          ) : !['Cancelled', 'No-Show'].includes(a.status) && (
            <Button size="small" onClick={() => app.open('recordForm', { appointmentId: a.id })}>Record service</Button>
          )}
        </Stack>
      </Box>
    );
  };

  return (
    <Box>
      <PageHeader
        title="Client profile"
        back={<Button startIcon={<ArrowBack />} color="inherit" onClick={() => app.go('clients')} sx={{ mb: 1, ml: -1 }}>All clients</Button>}
        actions={<>
          <Button variant="outlined" startIcon={<EditOutlined />} onClick={() => app.open('clientForm', { id })}>Edit client</Button>
          <Button variant="outlined" startIcon={<EventOutlined />} onClick={() => app.open('appointmentForm', { clientId: id })}>Book appointment</Button>
          <Button variant="contained" startIcon={<Add />} onClick={() => app.open('recordForm', { clientId: id })}>New service</Button>
        </>}
      />

      <Stack spacing={2.5}>
        <ClientFinder />
        <Section>
          <Stack direction="row" spacing={2} alignItems="center"
            sx={{ '& > .MuiAvatar-root': { width: { xs: 60, sm: 84 }, height: { xs: 60, sm: 84 }, fontSize: { xs: 23, sm: 32 } } }}>
            <ClientAvatar client={client} size={84} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h4" component="h2" sx={{ fontSize: { xs: 27, sm: 32 }, overflowWrap: 'anywhere' }}>{client.name}</Typography>
              <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                {(client.tags || []).map((t) => <Chip key={t} label={t} size="small" sx={{ bgcolor: 'soft.main' }} />)}
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.25, sm: 2 }} sx={{ mt: 1 }}>
                {client.phone && <Typography component="a" href={links.call} variant="body2" color="primary.main" sx={{ textDecoration: 'none' }}>{client.phone}</Typography>}
                {client.email && <Typography component="a" href={links.email} variant="body2" color="primary.main" sx={{ textDecoration: 'none', overflowWrap: 'anywhere' }}>{client.email}</Typography>}
              </Stack>
            </Box>
          </Stack>
          <Box sx={{ mt: 2 }}><ContactButtons client={client} /></Box>
        </Section>

        <Grid columns={4} sx={{ gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', lg: 'repeat(4, minmax(0,1fr))' } }}>
          <StatCard label="Total visits" value={stats.visits} icon={<History />} />
          <StatCard label="Total spent" value={app.money(stats.spent)} icon={<PaymentsOutlined />} />
          <StatCard label="Last visit" value={stats.lastVisit ? app.date(stats.lastVisit) : '—'} icon={<EventOutlined />} />
          <StatCard label="Average spend" value={app.money(stats.average)} icon={<TrendingUp />} />
        </Grid>

        <SafetyWarnings clientId={id} />

        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile
          sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tab value="history" label={`Service history (${records.length})`} />
          <Tab value="appointments" label={`Appointments (${appointments.length})`} />
          <Tab value="invoices" label={`Invoices (${invoices.length})`} />
          <Tab value="details" label="Details" />
          <Tab value="safety" label="Patch tests & consents" />
          <Tab value="photos" label={`Photos (${photos.length})`} />
        </Tabs>

        {tab === 'history' && (
          <Section title="Service history" subtitle="All visits, newest first"
            action={records[0] && (
              <Button size="small" startIcon={<ContentCopyOutlined />} onClick={() => app.open('recordForm', { repeatId: records[0].id })}>
                Repeat last formula/service
              </Button>
            )}>
            {records.length ? (
              <Box sx={{ ml: 0.75, pl: { xs: 2, sm: 3 }, borderLeft: 2, borderColor: 'divider' }}>
                <Stack spacing={2}>
                  {records.map((r) => {
                    const formulas = data.color_formulas.filter((f) => f.recordId === r.id).sort((a, b) => (a.order || 0) - (b.order || 0));
                    const count = photos.filter((p) => p.recordId === r.id).length;
                    return (
                      <Box key={r.id} sx={{ position: 'relative' }}>
                        <Box sx={{
                          position: 'absolute', left: { xs: -23, sm: -31 }, top: 7, width: 12, height: 12,
                          borderRadius: '50%', bgcolor: 'primary.main', border: 2, borderColor: 'background.paper',
                        }} />
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                          {app.date(r.date)}{r.time ? ` · ${app.time(r.time)}` : ''}
                        </Typography>
                        <Box sx={panelSx}>
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="h6" component="h3" sx={{ fontSize: 18, overflowWrap: 'anywhere' }}>{recordTitle(r)}</Typography>
                              <Typography variant="body2" color="text.secondary">
                                {[...new Set([r.categoryName, ...(r.services || []).map((s) => s.categoryName)].filter(Boolean))].join(', ')}
                                {' · '}{formatDuration(r.duration)} · {r.paymentMethod}
                              </Typography>
                            </Box>
                            <Typography fontWeight={700} color="primary.main" sx={{ flexShrink: 0 }}>{app.money(recordTotal(r))}</Typography>
                          </Stack>
                          {formulas.map((f) => {
                            const items = data.formula_items.filter((i) => i.formulaId === f.id);
                            return (
                              <Typography key={f.id} variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                                <strong>{f.name}:</strong>{' '}
                                {items.map((i) => `${[i.brand, i.shade].filter(Boolean).join(' ')} (${i.amount} ${i.unit})`).join(', ') || 'No products recorded'}
                              </Typography>
                            );
                          })}
                          {r.notes && <Typography variant="body2" color="text.secondary" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>{r.notes}</Typography>}
                          {r.details?.nextTime && (
                            <Typography variant="body2" sx={{ mt: 1, p: 1, bgcolor: 'soft.main', borderRadius: '10px' }}>
                              <strong>Next time:</strong> {r.details.nextTime}
                            </Typography>
                          )}
                          {count > 0 && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>{count} {count === 1 ? 'photo' : 'photos'}</Typography>}
                          <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 1.5 }}>
                            <Button size="small" variant="outlined" onClick={() => app.open('recordView', { id: r.id })}>View details</Button>
                            <Button size="small" startIcon={<ContentCopyOutlined />} onClick={() => app.open('recordForm', { repeatId: r.id })}>Repeat</Button>
                            <Button size="small" startIcon={<ReceiptLongOutlined />} onClick={() => app.open('receipt', { recordId: r.id })}>Receipt</Button>
                            <Box sx={{ flex: 1 }} />
                            <IconButton aria-label="Edit service record" onClick={() => app.open('recordForm', { id: r.id })}><EditOutlined fontSize="small" /></IconButton>
                            <IconButton aria-label="Delete service record" color="error" onClick={() => confirmDeleteRecord(app, r.id)}><DeleteOutline fontSize="small" /></IconButton>
                          </Stack>
                        </Box>
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            ) : (
              <Empty title="No visits recorded yet" description="Completed services for this client will appear here."
                action={<Button variant="contained" onClick={() => app.open('recordForm', { clientId: id })}>Record first visit</Button>} />
            )}
          </Section>
        )}

        {tab === 'appointments' && (
          <Grid columns={2} sx={{ alignItems: 'start' }}>
            <Section title="Upcoming appointments" action={
              <Button size="small" startIcon={<Add />} onClick={() => app.open('appointmentForm', { clientId: id })}>Book</Button>
            }>
              {upcoming.length ? <Stack spacing={1.5}>{upcoming.map(appointmentRow)}</Stack> : <Empty title="No upcoming appointments" />}
            </Section>
            <Section title="Past appointments">
              {past.length ? <Stack spacing={1.5}>{past.map(appointmentRow)}</Stack> : <Empty title="No past appointments" />}
            </Section>
          </Grid>
        )}

        {tab === 'invoices' && (
          <Section title="Invoices" subtitle="Newest first"
            action={<Button size="small" startIcon={<Add />} onClick={() => app.open('invoiceForm', { clientId: id })}>New invoice</Button>}>
            {invoices.length ? <InvoiceList invoices={invoices} showClient={false} /> : (
              <Empty title="No invoices yet" description="Invoices created for this client will appear here." />
            )}
          </Section>
        )}

        {tab === 'details' && (
          <Stack spacing={2}>
            <Grid columns={2} sx={{ alignItems: 'start' }}>
              <Section title="Personal details">
                <Grid columns={2}>
                  <Detail label="Full name">{client.name}</Detail>
                  <Detail label="Phone">
                    {client.phone ? (
                      <Stack spacing={0.5}>
                        <Box component="a" href={links.call} sx={{ color: 'primary.main' }}>{client.phone}</Box>
                        <Stack direction="row" spacing={1.5}>
                          <Box component="a" href={links.sms} sx={{ color: 'primary.main' }}>Text</Box>
                          <Box component="a" href={links.whatsapp} target="_blank" rel="noopener noreferrer" sx={{ color: 'primary.main' }}>WhatsApp</Box>
                        </Stack>
                      </Stack>
                    ) : ''}
                  </Detail>
                  <Detail label="Email">{client.email ? <Box component="a" href={links.email} sx={{ color: 'primary.main' }}>{client.email}</Box> : ''}</Detail>
                  <Detail label="Birthday">{client.birthday ? app.date(client.birthday) : ''}</Detail>
                  <Detail label="Address">{client.address}</Detail>
                  <Detail label="Found the salon through">{client.referral}</Detail>
                  <Detail label="Client since">{client.createdAt ? app.date(client.createdAt) : ''}</Detail>
                </Grid>
              </Section>
              <Section title="Hair profile">
                <Grid columns={2}>
                  <Detail label="Natural hair level">{display(hair.level)}</Detail>
                  <Detail label="Texture">{hair.texture}</Detail>
                  <Detail label="Density">{hair.density}</Detail>
                  <Detail label="Porosity">{hair.porosity}</Detail>
                  <Detail label="Scalp condition">{hair.scalp}</Detail>
                  <Detail label="Grey hair">{hair.grey === '' || hair.grey == null ? '' : `${hair.grey}%`}</Detail>
                </Grid>
              </Section>
              <Section title="Skin, allergies and health">
                <Stack spacing={2}>
                  <Detail label="Allergies / sensitivities">{client.allergies || 'None recorded'}</Detail>
                  <Detail label="Skin type">{client.skinType}</Detail>
                  <Detail label="Medical notes">{client.medicalNotes}</Detail>
                </Stack>
              </Section>
              <Section title="Notes and preferences">
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} color={client.notes ? 'text.primary' : 'text.secondary'}>
                  {client.notes || 'No notes or preferences recorded.'}
                </Typography>
              </Section>
            </Grid>
            <Box>
              <Button color="error" variant="outlined" startIcon={<DeleteOutline />} onClick={removeClient}>Delete client</Button>
            </Box>
          </Stack>
        )}

        {tab === 'safety' && (
          <Stack spacing={2}>
            <Section title="Patch tests" action={
              <Button size="small" startIcon={<Add />} onClick={() => setEditor({
                kind: 'patch', existing: false, values: { id: uid(), date: today(), product: '', result: 'Pass', notes: '' },
              })}>Add patch test</Button>
            }>
              {patches.length ? (
                <Stack spacing={1.5}>
                  {patches.map((p) => (
                    <Box key={p.id} sx={panelSx}>
                      <Stack direction="row" spacing={1} alignItems="flex-start">
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                            <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{p.product}</Typography>
                            <StatusChip status={p.result} />
                          </Stack>
                          <Typography variant="body2" color="text.secondary">{app.date(p.date)}</Typography>
                          {p.notes && <Typography variant="body2" sx={{ mt: 0.75, whiteSpace: 'pre-wrap' }}>{p.notes}</Typography>}
                        </Box>
                        <IconButton aria-label="Edit patch test" onClick={() => setEditor({ kind: 'patch', existing: true, values: { ...p } })}><EditOutlined fontSize="small" /></IconButton>
                        <IconButton aria-label="Delete patch test" color="error" onClick={() => deletePatch(p)}><DeleteOutline fontSize="small" /></IconButton>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              ) : <Empty title="No patch tests recorded" description="Record a patch test before performing chemical services." />}
            </Section>

            <Section title="Consents and waivers" action={
              <Button size="small" startIcon={<Add />} onClick={() => setEditor({
                kind: 'consent', existing: false,
                values: { id: uid(), date: today(), type: 'Chemical services', note: '', signature: '' },
              })}>Add consent</Button>
            }>
              {consents.length ? (
                <Stack spacing={1.5}>
                  {consents.map((c) => (
                    <Box key={c.id} sx={panelSx}>
                      <Stack direction="row" spacing={1} alignItems="flex-start">
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography fontWeight={600}>{c.type}</Typography>
                          <Typography variant="body2" color="text.secondary">{app.date(c.date)}</Typography>
                          <Typography variant="body2" sx={{ mt: 0.75, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.note}</Typography>
                          {c.signature && <Typography variant="body2" sx={{ mt: 0.75, fontStyle: 'italic' }}>Signed by {c.signature}</Typography>}
                        </Box>
                        <IconButton aria-label="Edit consent" onClick={() => setEditor({ kind: 'consent', existing: true, values: { ...c } })}><EditOutlined fontSize="small" /></IconButton>
                        <IconButton aria-label="Delete consent" color="error" onClick={() => deleteConsent(c)}><DeleteOutline fontSize="small" /></IconButton>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              ) : <Empty title="No consents recorded" description="Keep dated consent and waiver notes, for example for chemical services." />}
            </Section>
          </Stack>
        )}

        {tab === 'photos' && (
          <Section title="Before and after photos" subtitle="Select a photo to view it larger.">
            <PhotoGallery photos={photos} onAdd={addPhoto} onDelete={deletePhoto} />
          </Section>
        )}
      </Stack>

      {editor && (
        <EntityForm
          key={editor.values.id}
          title={`${editor.existing ? 'Edit' : 'Add'} ${editor.kind === 'patch' ? 'patch test' : 'consent'}`}
          initial={editor.values}
          fields={editor.kind === 'patch' ? PATCH_FIELDS : CONSENT_FIELDS}
          onSave={saveEditor}
          onClose={() => setEditor(null)}
          onDelete={editor.existing ? () => (editor.kind === 'patch' ? deletePatch(editor.values) : deleteConsent(editor.values)) : undefined}
        />
      )}
    </Box>
  );
}
