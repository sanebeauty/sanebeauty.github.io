import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Card, CardActionArea, Chip, Divider, IconButton, MenuItem, Stack,
  TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import EmailOutlined from '@mui/icons-material/EmailOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import ShareOutlined from '@mui/icons-material/ShareOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { useApp } from '../context.jsx';
import {
  ClientPicker, Detail, Empty, EntityForm, Fields, FormDialog, Grid, PageHeader, SearchField, Section,
  StatCard, StatusChip, validateFields,
} from '../components/common.jsx';
import { LoadMore, Missing, dateError, useLimit } from '../components/finance/shared.jsx';
import { PAYMENT_METHODS } from '../lib/constants.js';
import { clientName, findById, sorted } from '../lib/domain.js';
import {
  INVOICE_STATUSES, addInvoicePayment, deleteInvoice, findInvoice, hasDuplicateNumber, invoiceOutdated,
  invoiceSummary, invoiceTitle, invoiceTotals, issueInvoice, lineTotal, newInvoice, refreshInvoice,
  renumberInvoice, saveInvoice, sortInvoicesDesc, uninvoicedVisits,
} from '../lib/invoices.js';
import { buildInvoiceDocument, loadLogo, printInvoice } from '../lib/invoiceDocument.js';
import { deliverReceipt } from '../lib/receipts.js';
import { contactLinks, num, sum, today, uid } from '../lib/utils.js';

/** View the invoice of a visit, or start one with its services already filled in. */
export function openInvoiceFor(app, source) {
  const existing = findInvoice(app.data, source);
  if (existing) app.open('invoiceView', { id: existing.id });
  else app.open('invoiceForm', source);
}

const panelSx = { p: { xs: 1.5, sm: 2 }, border: 1, borderColor: 'divider', borderRadius: '16px' };

function AmountRow({ label, value, strong = false, color }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ py: 0.4 }}>
      <Typography variant="body2" fontWeight={strong ? 700 : 400} color={color} sx={{ overflowWrap: 'anywhere' }}>{label}</Typography>
      <Typography variant="body2" fontWeight={strong ? 700 : 500} color={color} sx={{ flexShrink: 0 }}>{value}</Typography>
    </Stack>
  );
}

function Totals({ invoice, summary }) {
  const { money } = useApp();
  const t = summary || invoiceTotals(invoice);
  return (
    <Box>
      <AmountRow label="Subtotal" value={money(t.subtotal)} />
      {t.discount > 0 && <AmountRow label={invoice.discountType === 'percent' ? `Discount (${num(invoice.discount)}%)` : 'Discount'} value={`-${money(t.discount)}`} />}
      {num(invoice.taxRate) > 0 && <AmountRow label={`${invoice.taxLabel || 'Tax'} (${num(invoice.taxRate)}%)`} value={money(t.tax)} />}
      {t.tip > 0 && <AmountRow label="Tip" value={money(t.tip)} />}
      <Divider sx={{ my: 1 }} />
      <AmountRow label="Total" value={money(t.total)} strong />
      {summary && (
        <>
          <AmountRow label="Paid" value={money(t.paid)} />
          <AmountRow label="Balance due" value={money(t.balance)} strong color="primary.main" />
          {t.overpaid > 0 && <AmountRow label="Overpaid" value={money(t.overpaid)} color="warning.main" />}
        </>
      )}
    </Box>
  );
}

// ---------- Create and edit ----------

export function InvoiceForm({ id, clientId, recordId, appointmentId, onClose }) {
  const app = useApp();
  const { data } = app;
  const existing = id ? findById(data.invoices, id) : null;
  const [values, setValues] = useState(() => structuredClone(
    existing || newInvoice(data, { clientId, recordId, appointmentId }),
  ));
  const [errors, setErrors] = useState({});
  const asDraft = useRef(false);

  if (id && !existing) return <Missing title="Invoice unavailable" onClose={onClose} />;

  const linked = Boolean(values.recordId || values.appointmentId);
  const locked = linked || Boolean(existing && invoiceSummary(data, existing).payments.length);
  const visits = existing ? [] : uninvoicedVisits(data, values.clientId);
  const visitKey = values.recordId ? `record:${values.recordId}` : values.appointmentId ? `appointment:${values.appointmentId}` : '';
  const record = values.recordId && findById(data.service_records, values.recordId);
  const paidVisit = !existing && record && record.paymentMethod !== 'Invoice';
  const set = (patch) => { setErrors({}); setValues((v) => ({ ...v, ...patch })); };
  const setItem = (itemId, patch) => set({ items: values.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) });

  const importVisit = (key) => {
    const visit = visits.find((v) => v.key === key);
    const { date, dueDate, notes } = values;
    set({
      ...newInvoice(data, { clientId: values.clientId, recordId: visit?.recordId, appointmentId: visit?.appointmentId }),
      date, dueDate, notes,
    });
  };

  const addItem = (service) => set({
    items: [...values.items, {
      id: uid(), serviceId: service?.id || '', name: service?.name || '', description: '', quantity: 1,
      price: service ? num(service.price) : '',
      categoryName: findById(data.categories, service?.categoryId)?.name || 'Other',
    }],
  });

  const fields = [
    { name: 'date', label: 'Invoice date', type: 'date', required: true, validate: dateError },
    {
      name: 'dueDate', label: 'Due date', type: 'date',
      validate: (v, all) => dateError(v) || (v < all.date ? 'The due date cannot be before the invoice date.' : ''),
    },
  ];
  const amountFields = [
    {
      name: 'discountType', label: 'Discount type', type: 'select', required: true,
      options: [{ value: 'amount', label: 'Fixed amount' }, { value: 'percent', label: 'Percentage' }],
    },
    {
      name: 'discount', label: values.discountType === 'percent' ? 'Discount (%)' : 'Discount', type: 'number', min: 0, step: '0.01',
      max: values.discountType === 'percent' ? 100 : undefined,
    },
    { name: 'taxRate', label: `${values.taxLabel || 'Tax'} (%)`, type: 'number', min: 0, max: 100, step: '0.001' },
    { name: 'tip', label: 'Tip', type: 'number', min: 0, step: '0.01' },
    { name: 'notes', label: 'Notes for the client', type: 'multiline', placeholder: 'For example, how to pay by Zelle' },
  ];
  const services = sorted(data.services).filter((s) => s.active !== false && !s.hidden);

  const submit = async () => {
    const draft = asDraft.current;
    asDraft.current = false;
    const errs = validateFields([...fields, ...amountFields], values);
    if (!values.clientId) errs.clientId = 'Choose a client.';
    setErrors(errs);
    if (Object.keys(errs).length) throw new Error('Please correct the highlighted fields.');
    const status = draft ? 'draft' : 'issued';
    const saved = await app.run((tx) => saveInvoice(tx, { ...values, id, status }), {
      message: '', throwError: true,
    });
    app.notify(existing ? 'Invoice updated' : `Invoice ${saved.number} ${draft ? 'saved as a draft' : 'created'}`);
    onClose();
    if (!existing) app.open('invoiceView', { id: saved.id });
  };
  const canDraft = !existing || existing.status === 'draft';

  return (
    <FormDialog
      title={existing ? `Edit invoice ${existing.number}` : 'New invoice'}
      maxWidth="md" onClose={onClose} onSubmit={submit}
      submitLabel={canDraft ? 'Create invoice' : 'Save changes'}
      extraActions={canDraft && (
        <Button type="submit" variant="outlined" onClick={() => { asDraft.current = true; }}>Save draft</Button>
      )}
    >
      <Stack spacing={2.5}>
        <ClientPicker value={values.clientId} disabled={locked} error={errors.clientId}
          onChange={(value) => set({ clientId: value })} />
        {!existing && values.clientId && (visits.length > 0 || linked) && (
          <TextField select label="Import services from" value={visitKey} onChange={(e) => importVisit(e.target.value)}
            helperText="Services, prices, discount and tip are copied from the visit.">
            <MenuItem value="">Nothing, add services myself</MenuItem>
            {visits.map((v) => (
              <MenuItem key={v.key} value={v.key} sx={{ whiteSpace: 'normal' }}>
                {app.date(v.date)} · {v.title} · {app.money(v.amount)}{v.appointmentId ? ' (appointment)' : ''}
              </MenuItem>
            ))}
          </TextField>
        )}
        {paidVisit && (
          <Alert severity="info">
            This visit is already recorded as paid by {record.paymentMethod}, so its payment counts toward this invoice and tax starts at 0%.
          </Alert>
        )}
        <Fields fields={fields} values={values} onChange={setValues} errors={errors} />

        <Box>
          <Typography variant="h6" component="h3" sx={{ fontSize: 18, mb: 1.5 }}>Services</Typography>
          <Stack spacing={1.5}>
            {values.items.map((item, index) => (
              <Box key={item.id} sx={{
                display: 'grid', gap: 1.25, alignItems: 'center',
                gridTemplateColumns: { xs: '72px minmax(0,1fr) auto 44px', sm: 'minmax(0,1fr) 80px 120px 100px 44px' },
                ...(index ? { borderTop: { xs: 1, sm: 0 }, borderColor: { xs: 'divider' }, pt: { xs: 1.5, sm: 0 } } : {}),
              }}>
                <TextField label="Service" value={item.name} onChange={(e) => setItem(item.id, { name: e.target.value })}
                  sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }} />
                <TextField label="Qty" type="number" value={item.quantity} onChange={(e) => setItem(item.id, { quantity: e.target.value })}
                  slotProps={{ htmlInput: { min: 0, step: 'any' } }} />
                <TextField label="Price" type="number" value={item.price} onChange={(e) => setItem(item.id, { price: e.target.value })}
                  slotProps={{ htmlInput: { min: 0, step: '0.01' } }} />
                <Typography fontWeight={600} sx={{ textAlign: 'right' }}>{app.money(lineTotal(item))}</Typography>
                <IconButton aria-label={`Remove ${item.name || 'line'}`} color="error"
                  onClick={() => set({ items: values.items.filter((i) => i.id !== item.id) })}><DeleteOutline fontSize="small" /></IconButton>
              </Box>
            ))}
            {!values.items.length && <Typography variant="body2" color="text.secondary">No services added yet.</Typography>}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Autocomplete
                key={values.items.length} sx={{ flex: 1 }} options={services} value={null} blurOnSelect
                groupBy={(s) => findById(data.categories, s.categoryId)?.name || 'Other'}
                getOptionLabel={(s) => `${s.name} · ${app.money(s.price)}`}
                getOptionKey={(s) => s.id}
                onChange={(_, s) => s && addItem(s)}
                renderInput={(params) => <TextField {...params} label="Add from service menu" />}
              />
              <Button variant="outlined" startIcon={<AddIcon />} onClick={() => addItem()}>Custom line</Button>
            </Stack>
          </Stack>
        </Box>

        <Fields fields={amountFields} values={values} onChange={setValues} errors={errors} />
        <Box sx={{ ...panelSx, bgcolor: 'soft.main' }}><Totals invoice={values} /></Box>
      </Stack>
    </FormDialog>
  );
}

// ---------- Payments ----------

export function InvoicePaymentForm({ id, onClose }) {
  const app = useApp();
  const invoice = findById(app.data.invoices, id);
  const [balance] = useState(() => (invoice ? invoiceSummary(app.data, invoice).balance : 0));
  if (!invoice) return <Missing title="Invoice unavailable" onClose={onClose} />;
  return (
    <EntityForm
      title={`Record payment · ${invoice.number}`}
      submitLabel="Record payment"
      initial={{ amount: balance, method: 'Cash', date: today(), notes: '' }}
      fields={[
        {
          name: 'amount', label: 'Amount received', type: 'number', required: true, min: 0.01, step: '0.01', autoFocus: true,
          helper: `Balance due: ${app.money(balance)}. Enter less for a partial payment.`,
          validate: (v) => (num(v) > balance ? `The balance due is ${app.money(balance)}.` : ''),
        },
        { name: 'method', label: 'Payment method', type: 'select', required: true, options: PAYMENT_METHODS },
        { name: 'date', label: 'Payment date', type: 'date', required: true, validate: dateError },
        { name: 'notes', label: 'Note (optional)' },
      ]}
      onClose={onClose}
      onSave={async (values) => {
        await app.run((tx) => addInvoicePayment(tx, id, values), { message: 'Payment recorded', throwError: true });
        onClose();
      }}
    />
  );
}

// ---------- View and share ----------

export function InvoiceView({ id, onClose }) {
  const app = useApp();
  const { data, settings, money, date } = app;
  const [logo, setLogo] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    loadLogo(settings).then((value) => { if (active) setLogo(value); });
    return () => { active = false; };
  }, [settings.logo]);

  const invoice = findById(data.invoices, id);
  if (!invoice) return <Missing title="Invoice unavailable" onClose={onClose} />;

  const summary = invoiceSummary(data, invoice);
  const client = findById(data.clients, invoice.clientId);
  const draft = summary.status === 'Draft';
  const firstName = client?.name?.trim().split(/\s+/)[0] || 'there';
  const business = settings.businessName || 'Sané Beauty';
  const message = `Hi ${firstName}, here is invoice ${invoice.number} from ${business} for ${money(summary.total)}. `
    + (summary.balance > 0
      ? `${summary.paid > 0 ? `We have received ${money(summary.paid)}. ` : ''}Balance due: ${money(summary.balance)}${invoice.dueDate ? ` by ${date(invoice.dueDate)}` : ''}.`
      : 'It is paid in full.')
    + (invoice.notes ? `\n\n${invoice.notes}` : '') + '\n\nThank you!';
  const links = contactLinks(client || {}, message, `Invoice ${invoice.number} from ${business}`);

  const work = async (action) => {
    if (busy) return;
    setBusy(true);
    try {
      await action(buildInvoiceDocument(data, settings, id, logo || await loadLogo(settings)));
    } catch (error) {
      app.notify(error.message || 'The invoice could not be created. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };
  const deliver = (share, note) => work(async (doc) => {
    const result = await deliverReceipt(doc, money, 'pdf', share);
    if (result === 'downloaded') app.notify(note || 'PDF invoice downloaded');
    if (result === 'shared') app.notify('Invoice shared');
  });

  const removeInvoice = async () => {
    const ok = await app.remove((tx) => deleteInvoice(tx, id), {
      title: `Delete invoice ${invoice.number}?`,
      message: 'The invoice will be deleted and its number will not be used again. Payments of the linked visit are kept.',
      success: 'Invoice deleted',
    });
    if (ok) onClose();
  };
  const removePayment = (payment) => app.remove((tx) => tx.delete('payments', payment.id), {
    title: 'Delete payment?',
    message: `${money(payment.amount)} by ${payment.method} on ${date(payment.date)} will be removed from this invoice and from your income.`,
    success: 'Payment deleted',
  });

  return (
    <FormDialog
      title={`Invoice ${invoice.number}`} onClose={onClose} hideSubmit maxWidth="md"
      deleteAction={<Button color="error" startIcon={<DeleteOutline />} onClick={removeInvoice}>Delete</Button>}
      extraActions={<Button variant="outlined" startIcon={<EditOutlined />} onClick={() => app.open('invoiceForm', { id })}>Edit</Button>}
    >
      <Stack spacing={2.5}>
        {hasDuplicateNumber(data, invoice) && (
          <Alert severity="warning" action={
            <Button color="inherit" onClick={() => app.run((tx) => renumberInvoice(tx, id), { message: 'New invoice number assigned' })}>Assign new number</Button>
          }>Another invoice also uses {invoice.number}. This can happen when two devices work offline.</Alert>
        )}
        {invoiceOutdated(data, invoice) && (
          <Alert severity="info" action={
            <Button color="inherit" onClick={() => app.run((tx) => refreshInvoice(tx, id), { message: 'Invoice updated from the service record', undo: true })}>Update invoice</Button>
          }>The amounts on this invoice differ from its service record.</Alert>
        )}
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" sx={{ overflowWrap: 'anywhere' }}>{client?.name || 'Unknown client'}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {[client?.phone, client?.email].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
          <StatusChip status={summary.status} size="medium" />
        </Stack>
        <Grid columns={{ xs: 'repeat(2, minmax(0,1fr))', sm: 'repeat(4, minmax(0,1fr))' }}>
          <Detail label="Invoice date">{date(invoice.date)}</Detail>
          <Detail label="Due date">{invoice.dueDate ? date(invoice.dueDate) : ''}</Detail>
          <Detail label="Total">{money(summary.total)}</Detail>
          <Detail label="Balance due"><strong>{money(summary.balance)}</strong></Detail>
        </Grid>

        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {draft && (
            <Button variant="contained" onClick={() => app.run((tx) => issueInvoice(tx, id), { message: `Invoice ${invoice.number} issued` })}>Issue invoice</Button>
          )}
          {summary.balance > 0 && (
            <Button variant={draft ? 'outlined' : 'contained'} startIcon={<PaymentsOutlined />} onClick={() => app.open('invoicePayment', { id })}>Record payment</Button>
          )}
          {invoice.recordId && findById(data.service_records, invoice.recordId) && (
            <Button onClick={() => app.open('recordView', { id: invoice.recordId })}>View service record</Button>
          )}
          {invoice.appointmentId && findById(data.appointments, invoice.appointmentId) && (
            <Button onClick={() => app.open('appointmentView', { id: invoice.appointmentId })}>View appointment</Button>
          )}
        </Stack>

        <Box sx={panelSx}>
          <Stack spacing={1.25} divider={<Divider flexItem />}>
            {invoice.items.map((item) => (
              <Stack key={item.id} direction="row" justifyContent="space-between" spacing={2}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{item.name}</Typography>
                  <Typography variant="caption" color="text.secondary">{num(item.quantity)} × {money(item.price)}</Typography>
                </Box>
                <Typography variant="body2" sx={{ flexShrink: 0 }}>{money(lineTotal(item))}</Typography>
              </Stack>
            ))}
          </Stack>
          <Divider sx={{ my: 1.5 }} />
          <Totals invoice={invoice} summary={summary} />
        </Box>

        <Box sx={panelSx}>
          <Typography variant="h6" component="h3" sx={{ fontSize: 18, mb: 1 }}>Payments</Typography>
          {summary.payments.length ? (
            <Stack divider={<Divider flexItem />}>
              {summary.payments.map((p) => (
                <Stack key={p.id} direction="row" alignItems="center" spacing={1} sx={{ py: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600}>{money(p.amount)} · {p.method}</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                      {[date(p.date), p.kind === 'deposit' ? 'Deposit' : p.kind === 'service' ? 'Recorded with the visit' : '', p.notes].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  {p.invoiceId === id && (
                    <IconButton aria-label="Delete payment" color="error" onClick={() => removePayment(p)}><DeleteOutline fontSize="small" /></IconButton>
                  )}
                </Stack>
              ))}
            </Stack>
          ) : <Typography variant="body2" color="text.secondary">No payments recorded yet.</Typography>}
        </Box>
        {invoice.notes && <Detail label="Notes for the client">{invoice.notes}</Detail>}

        <Box sx={panelSx}>
          <Typography variant="h6" component="h3" sx={{ fontSize: 18, mb: 1.5 }}>Send or save</Typography>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button variant="contained" startIcon={<ShareOutlined />} disabled={busy} onClick={() => deliver(true)}>Share PDF</Button>
            <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={busy} onClick={() => deliver(false)}>Download PDF</Button>
            <Button variant="outlined" startIcon={<PrintOutlined />} disabled={busy} onClick={() => work((doc) => printInvoice(doc, money))}>Print</Button>
            {[['Email', links.email, <EmailOutlined />], ['WhatsApp', links.whatsapp, <WhatsApp />]].map(([label, href, icon]) => (
              <Button
                key={label} variant="outlined" startIcon={icon} disabled={!href || busy}
                component={href ? 'a' : 'button'} href={href || undefined}
                target={label === 'WhatsApp' && href ? '_blank' : undefined} rel="noopener noreferrer"
                onClick={() => deliver(false, `PDF downloaded. Attach it to your ${label} message.`)}
              >{label}</Button>
            ))}
          </Stack>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.25 }}>
            On phones, Share PDF sends the file straight to WhatsApp, Messages or email. The Email and WhatsApp buttons open a
            message to this client and download the PDF for you to attach.
            {(!client?.phone || !client?.email) && ` This client has no ${[!client?.phone && 'phone number', !client?.email && 'email address'].filter(Boolean).join(' or ')} saved.`}
          </Typography>
        </Box>
      </Stack>
    </FormDialog>
  );
}

// ---------- Lists ----------

export function InvoiceList({ invoices, showClient = true }) {
  const app = useApp();
  return (
    <Stack spacing={1.25}>
      {invoices.map((invoice) => {
        const s = invoiceSummary(app.data, invoice);
        return (
          <Card key={invoice.id}>
            <CardActionArea onClick={() => app.open('invoiceView', { id: invoice.id })} sx={{ p: 2 }}>
              <Stack direction="row" justifyContent="space-between" spacing={2}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>
                    {invoice.number}{showClient ? ` · ${clientName(app.data, invoice.clientId)}` : ''}
                  </Typography>
                  <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{invoiceTitle(invoice)}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {app.date(invoice.date)}{s.balance > 0 && invoice.dueDate ? ` · Due ${app.date(invoice.dueDate)}` : ''}
                  </Typography>
                </Box>
                <Stack alignItems="flex-end" spacing={0.75} sx={{ flexShrink: 0 }}>
                  <Typography fontWeight={700} color="primary.main">{app.money(s.total)}</Typography>
                  <StatusChip status={s.status} />
                  {s.paid > 0 && s.balance > 0 && <Typography variant="caption" color="text.secondary">{app.money(s.balance)} due</Typography>}
                </Stack>
              </Stack>
            </CardActionArea>
          </Card>
        );
      })}
    </Stack>
  );
}

export default function Invoices() {
  const app = useApp();
  const { data } = app;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const all = useMemo(() => sortInvoicesDesc(data.invoices).map((invoice) => ({
    invoice, ...invoiceSummary(data, invoice),
  })), [data]);
  const q = query.trim().toLowerCase();
  const visible = all.filter(({ invoice, status: s }) => (!status || s === status)
    && (!q || [invoice.number, clientName(data, invoice.clientId), invoiceTitle(invoice)].some((v) => v.toLowerCase().includes(q))));
  const [limit, more] = useLimit(`${q}:${status}`, 30);
  const open = all.filter((i) => i.status !== 'Draft');
  const overdue = all.filter((i) => i.status === 'Overdue');
  const drafts = all.filter((i) => i.status === 'Draft').length;
  const create = <Button variant="contained" startIcon={<AddIcon />} onClick={() => app.open('invoiceForm')}>New invoice</Button>;

  return (
    <Box>
      <PageHeader title="Invoices" subtitle="Bill clients, track balances and share polished PDFs." actions={create} />
      <Stack spacing={2.5}>
        <Grid columns={{ xs: 'repeat(2, minmax(0,1fr))', md: 'repeat(3, minmax(0,1fr))' }}>
          <StatCard label="Outstanding" value={app.money(sum(open, (i) => i.balance))} icon={<RequestQuoteOutlined />}
            hint={`${open.filter((i) => i.balance > 0).length} unpaid or partially paid`} />
          <StatCard label="Overdue" value={app.money(sum(overdue, (i) => i.balance))} color={overdue.length ? 'error.main' : 'primary.main'}
            hint={`${overdue.length} ${overdue.length === 1 ? 'invoice' : 'invoices'}`} onClick={() => setStatus('Overdue')} />
          <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
            <StatCard label="Drafts" value={drafts} hint="Not issued yet" onClick={() => setStatus('Draft')} />
          </Box>
        </Grid>
        <Section>
          <Stack spacing={1.5}>
            <SearchField value={query} onChange={setQuery} placeholder="Search invoice number, client or service" />
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label="Invoice status">
              {['', ...INVOICE_STATUSES].map((s) => (
                <Chip key={s} label={s || 'All'} onClick={() => setStatus(s)} aria-pressed={status === s}
                  color={status === s ? 'primary' : 'default'} variant={status === s ? 'filled' : 'outlined'} sx={{ minHeight: 38 }} />
              ))}
            </Stack>
          </Stack>
        </Section>
        {visible.length ? (
          <Box>
            <InvoiceList invoices={visible.slice(0, limit).map((i) => i.invoice)} />
            <LoadMore shown={limit} total={visible.length} onClick={more} />
          </Box>
        ) : (
          <Section>
            <Empty icon={<RequestQuoteOutlined />} title={all.length ? 'No matching invoices' : 'No invoices yet'}
              description={all.length ? 'Try another search or status.' : 'Create one from a completed visit, or add services yourself.'}
              action={all.length ? <Button variant="outlined" onClick={() => { setQuery(''); setStatus(''); }}>Clear filters</Button> : create} />
          </Section>
        )}
      </Stack>
    </Box>
  );
}
