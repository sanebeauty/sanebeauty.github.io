import React, { useMemo, useState } from 'react';
import {
  Box, Button, Card, CardActionArea, Chip, IconButton, MenuItem, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import History from '@mui/icons-material/History';
import { useApp } from '../context.jsx';
import { PageHeader, Section, StatCard, Empty, Grid, SearchField, ClientAvatar } from '../components/common.jsx';
import {
  clientName, findById, recordTitle, recordTotal, sortRecordsDesc, sorted,
} from '../lib/domain.js';
import { PAYMENT_METHODS } from '../lib/constants.js';
import { formatDuration, sum } from '../lib/utils.js';
import { BILL_BY_INVOICE, findInvoice } from '../lib/invoices.js';
import { InvoiceView } from './Invoices.jsx';
import RecordEditor from '../components/clients/RecordEditor.jsx';
import { RecordDetailsView, ReceiptView, confirmDeleteRecord } from '../components/clients/RecordDetailsView.jsx';

export function RecordForm(props) {
  return <RecordEditor {...props} />;
}
export function RecordView(props) {
  return <RecordDetailsView {...props} />;
}
export function Receipt(props) {
  const { data } = useApp();
  // A visit billed by invoice may still be unpaid, so its document is the invoice.
  const record = props.recordId && findById(data.service_records, props.recordId);
  const invoice = record?.paymentMethod === BILL_BY_INVOICE && findInvoice(data, { recordId: record.id });
  if (invoice) return <InvoiceView id={invoice.id} onClose={props.onClose} />;
  return <ReceiptView {...props} />;
}

export default function Records() {
  const app = useApp();
  const { data, params } = app;
  const [query, setQuery] = useState('');
  const [clientId, setClientId] = useState(params?.clientId || '');
  const [categoryId, setCategoryId] = useState(params?.categoryId || '');
  const [method, setMethod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [limit, setLimit] = useState(30);

  const clients = useMemo(() => [...data.clients].sort((a, b) => a.name.localeCompare(b.name)), [data.clients]);
  const invalidRange = Boolean(from && to && from > to);

  const records = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = data.service_records.filter((r) => {
      if (clientId && r.clientId !== clientId) return false;
      if (categoryId && r.categoryId !== categoryId && !(r.services || []).some((s) => s.categoryId === categoryId)) return false;
      if (method && r.paymentMethod !== method) return false;
      if (from && r.date < from) return false;
      if (to && r.date > to) return false;
      if (!q) return true;
      const c = findById(data.clients, r.clientId);
      const formulas = data.color_formulas.filter((f) => f.recordId === r.id);
      const items = data.formula_items.filter((i) => i.recordId === r.id);
      const text = [
        c?.name, c?.phone, c?.email, r.categoryName, recordTitle(r), r.notes, r.paymentMethod, r.date,
        ...Object.values(r.details || {}).flat(),
        ...formulas.flatMap((f) => [f.name, f.developerBrand, f.lightener, f.placement]),
        ...items.flatMap((i) => [i.brand, i.shade]),
      ].filter((v) => v != null && typeof v !== 'object').join(' ').toLowerCase();
      return text.includes(q);
    });
    const result = sortRecordsDesc(filtered);
    if (sort === 'oldest') result.reverse();
    if (sort === 'highest') result.sort((a, b) => recordTotal(b) - recordTotal(a));
    if (sort === 'lowest') result.sort((a, b) => recordTotal(a) - recordTotal(b));
    return result;
  }, [data, query, clientId, categoryId, method, from, to, sort]);

  const last = sortRecordsDesc(data.service_records.filter((r) => !clientId || r.clientId === clientId))[0];
  const filtered = Boolean(query || clientId || categoryId || method || from || to);
  const clear = () => {
    setQuery(''); setClientId(''); setCategoryId(''); setMethod(''); setFrom(''); setTo('');
  };

  return (
    <Box>
      <PageHeader
        title="Service history"
        subtitle="Every visit, formula and finishing detail."
        actions={<>
          {last && (
            <Button variant="outlined" startIcon={<ContentCopyOutlined />} onClick={() => app.open('recordForm', { repeatId: last.id })}>
              Repeat last formula/service
            </Button>
          )}
          <Button variant="contained" startIcon={<Add />} onClick={() => app.open('recordForm', clientId ? { clientId } : {})}>
            New service record
          </Button>
        </>}
      />
      <Stack spacing={2.5}>
        <Grid columns={3} sx={{ gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', md: 'repeat(3, minmax(0,1fr))' } }}>
          <StatCard label={filtered ? 'Matching visits' : 'Total visits'} value={records.length} icon={<History />} />
          <StatCard label="Total charged" value={app.money(sum(records, recordTotal))} hint="Including tips, after discounts" />
          <StatCard label="Average spend" value={app.money(records.length ? sum(records, recordTotal) / records.length : 0)} />
        </Grid>

        <Section>
          <Stack spacing={1.5}>
            <SearchField value={query} onChange={setQuery} placeholder="Search clients, services, formulas or notes" />
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', lg: 'repeat(3, minmax(0,1fr))' }, gap: 1.5 }}>
              <TextField select label="Client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <MenuItem value="">All clients</MenuItem>
                {clients.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
              </TextField>
              <TextField select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <MenuItem value="">All categories</MenuItem>
                {sorted(data.categories).map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
              </TextField>
              <TextField select label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
                <MenuItem value="">All payment methods</MenuItem>
                {[...PAYMENT_METHODS, BILL_BY_INVOICE].map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
              </TextField>
              <TextField select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
                <MenuItem value="newest">Newest first</MenuItem>
                <MenuItem value="oldest">Oldest first</MenuItem>
                <MenuItem value="highest">Highest total</MenuItem>
                <MenuItem value="lowest">Lowest total</MenuItem>
              </TextField>
              <TextField type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }} />
              <TextField type="date" label="To" value={to} onChange={(e) => setTo(e.target.value)}
                error={invalidRange} helperText={invalidRange ? 'End date must be on or after the start date.' : ''}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: from || undefined } }} />
            </Box>
            {filtered && <Box><Button size="small" onClick={clear}>Clear filters</Button></Box>}
          </Stack>
        </Section>

        {records.length ? (
          <Stack spacing={1.5}>
            {records.slice(0, limit).map((r) => {
              const client = findById(data.clients, r.clientId);
              return (
                <Card key={r.id}>
                  <CardActionArea onClick={() => app.open('recordView', { id: r.id })} sx={{ p: 2 }}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <ClientAvatar client={client} size={46} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={0.5}>
                          <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{recordTitle(r)}</Typography>
                          <Typography fontWeight={700} color="primary.main">{app.money(recordTotal(r))}</Typography>
                        </Stack>
                        <Typography variant="body2">{clientName(data, r.clientId)}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {app.date(r.date)}{r.time ? ` · ${app.time(r.time)}` : ''} · {formatDuration(r.duration)}
                        </Typography>
                        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                          {[...new Set([r.categoryName, ...(r.services || []).map((s) => s.categoryName)].filter(Boolean))].map((name) => (
                            <Chip key={name} size="small" label={name} sx={{ bgcolor: 'soft.main' }} />
                          ))}
                          <Chip size="small" variant="outlined" label={r.paymentMethod || '—'} />
                        </Stack>
                      </Box>
                    </Stack>
                  </CardActionArea>
                  <Stack direction="row" justifyContent="flex-end" spacing={0.5} sx={{ px: 1, py: 0.5, borderTop: 1, borderColor: 'divider' }}>
                    {[
                      ['Repeat service', <ContentCopyOutlined fontSize="small" />, () => app.open('recordForm', { repeatId: r.id })],
                      ['View receipt', <ReceiptLongOutlined fontSize="small" />, () => app.open('receipt', { recordId: r.id })],
                      ['Edit service record', <EditOutlined fontSize="small" />, () => app.open('recordForm', { id: r.id })],
                      ['Delete service record', <DeleteOutline fontSize="small" />, () => confirmDeleteRecord(app, r.id)],
                    ].map(([label, icon, action]) => (
                      <Tooltip key={label} title={label}>
                        <IconButton aria-label={label} onClick={action} color={label.startsWith('Delete') ? 'error' : 'default'}>{icon}</IconButton>
                      </Tooltip>
                    ))}
                  </Stack>
                </Card>
              );
            })}
            {records.length > limit && (
              <Box sx={{ textAlign: 'center' }}>
                <Button variant="outlined" onClick={() => setLimit((n) => n + 30)}>Show more ({records.length - limit} remaining)</Button>
              </Box>
            )}
          </Stack>
        ) : (
          <Section>
            <Empty
              title={filtered ? 'No matching service records' : 'No service records yet'}
              description={filtered ? 'Try changing your search or filters.' : 'Record a completed visit to start building your clients’ service history.'}
              action={filtered
                ? <Button variant="outlined" onClick={clear}>Clear filters</Button>
                : <Button variant="contained" onClick={() => app.open('recordForm', {})}>New service record</Button>}
            />
          </Section>
        )}
      </Stack>
    </Box>
  );
}
