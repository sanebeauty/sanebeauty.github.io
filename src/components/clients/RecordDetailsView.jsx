import React, { useMemo, useState } from 'react';
import { Box, Button, Chip, Divider, Stack, Typography } from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import ShareOutlined from '@mui/icons-material/ShareOutlined';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import { useApp } from '../../context.jsx';
import { findInvoice } from '../../lib/invoices.js';
import { openInvoiceFor } from '../../pages/Invoices.jsx';
import { Detail, Empty, FormDialog, Grid, ClientAvatar } from '../common.jsx';
import { deleteServiceRecord, findById, loadServiceRecord, recordTitle, recordTotal } from '../../lib/domain.js';
import { formatDuration, round, sum } from '../../lib/utils.js';
import { PhotoGallery, panelSx } from './shared.jsx';
import { DETAIL_FIELDS, kindLabel, recordKinds } from './recordDetails.jsx';
import { getDeposits } from './recordState.js';
import { buildReceipt, deliverReceipt } from '../../lib/receipts.js';

export function confirmDeleteRecord(app, id) {
  return app.remove((tx) => deleteServiceRecord(tx, id), {
    title: 'Delete service record?',
    message: 'This visit, its photos and its service payment will be deleted. Used products will be returned to inventory.',
    success: 'Service record deleted',
  });
}

const roleLabel = { color: 'Color', developer: 'Developer', lightener: 'Lightener', product: 'Product' };

function ItemList({ items }) {
  return (
    <Stack spacing={0.75}>
      {items.map((item) => (
        <Stack key={item.id} direction="row" justifyContent="space-between" spacing={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {[item.brand, item.shade].filter(Boolean).join(' ') || 'Product'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {roleLabel[item.role] || 'Product'}{item.productId ? ' · Inventory' : ''}
            </Typography>
          </Box>
          <Typography variant="body2" fontWeight={600} sx={{ flexShrink: 0 }}>
            {item.amount} {item.unit === 'unit' ? 'units' : item.unit}
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}

export function RecordDetailsView({ id, onClose }) {
  const app = useApp();
  const { data } = app;
  const loaded = useMemo(() => loadServiceRecord(data, id), [data, id]);

  if (!loaded) {
    return <FormDialog title="Service record" onClose={onClose} hideSubmit><Empty title="This service record is no longer available" /></FormDialog>;
  }
  const { record: r, formulas, usage, photos } = loaded;
  const client = findById(data.clients, r.clientId);
  const deposit = sum(getDeposits(data, r), (p) => p.amount);
  const total = recordTotal(r);
  const kinds = recordKinds(data, r);
  const details = r.details || {};

  return (
    <FormDialog title="Service record" onClose={onClose} hideSubmit maxWidth="md"
      deleteAction={<Button color="error" startIcon={<DeleteOutline />} onClick={async () => {
        if (await confirmDeleteRecord(app, id)) onClose();
      }}>Delete</Button>}
      extraActions={<Button variant="contained" startIcon={<EditOutlined />} onClick={() => app.open('recordForm', { id })}>Edit</Button>}
    >
      <Stack spacing={2.5}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <ClientAvatar client={client} size={50} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6">{recordTitle(r)}</Typography>
            {client && (
              <Button size="small" sx={{ px: 0, minHeight: 28 }} onClick={() => {
                app.closeAll();
                app.go('client', { id: client.id });
              }}>{client.name}</Button>
            )}
            <Typography variant="body2" color="text.secondary">
              {app.date(r.date)}{r.time ? ` · ${app.time(r.time)}` : ''} · {formatDuration(r.duration)}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Button variant="outlined" startIcon={<ContentCopyOutlined />} onClick={() => app.open('recordForm', { repeatId: id })}>Repeat last formula/service</Button>
          <Button variant="outlined" startIcon={<ReceiptLongOutlined />} onClick={() => app.open('receipt', { recordId: id })}>Receipt</Button>
          <Button variant="outlined" startIcon={<RequestQuoteOutlined />} onClick={() => openInvoiceFor(app, { recordId: id, appointmentId: r.appointmentId })}>
            {findInvoice(data, { recordId: id, appointmentId: r.appointmentId }) ? 'View invoice' : 'Create invoice'}
          </Button>
          {r.appointmentId && findById(data.appointments, r.appointmentId) && (
            <Button onClick={() => app.open('appointmentView', { id: r.appointmentId })}>View appointment</Button>
          )}
        </Stack>

        <Box>
          <Typography variant="h6" sx={{ mb: 1, fontSize: 18 }}>Services</Typography>
          <Stack spacing={1}>
            {(r.services || []).map((s, i) => (
              <Stack key={i} direction="row" justifyContent="space-between" spacing={1}>
                <Box>
                  <Typography variant="body2" fontWeight={600}>{s.name}</Typography>
                  <Typography variant="caption" color="text.secondary">{s.categoryName || r.categoryName} · {formatDuration(s.duration)}</Typography>
                </Box>
                <Typography variant="body2">{app.money(s.price)}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>

        {kinds.map((kind) => {
          const fields = (DETAIL_FIELDS[kind] || []).filter((f) => {
            const v = details[f.name];
            return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
          });
          if (!fields.length && !(kind === 'chemical' && formulas.length)) return null;
          return (
            <Stack key={kind} spacing={1.5}>
              <Divider />
              <Typography variant="h6" sx={{ fontSize: 18 }}>{kindLabel(kind)}</Typography>
              {fields.length > 0 && (
                <Grid columns={2}>
                  {fields.map((f) => (
                    <Box key={f.name} sx={{ gridColumn: f.type === 'multiline' ? '1 / -1' : 'auto', minWidth: 0 }}>
                      <Detail label={f.label}>
                        {Array.isArray(details[f.name]) ? (
                          <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
                            {details[f.name].map((v) => <Chip key={v} size="small" label={v} />)}
                          </Stack>
                        ) : String(details[f.name])}
                      </Detail>
                    </Box>
                  ))}
                </Grid>
              )}
              {kind === 'chemical' && formulas.map((f, i) => (
                <FormulaView key={f.id} formula={f} index={i} />
              ))}
            </Stack>
          );
        })}
        {!kinds.includes('chemical') && formulas.map((f, i) => <FormulaView key={f.id} formula={f} index={i} />)}

        {usage.length > 0 && (
          <Box sx={panelSx}>
            <Typography fontWeight={600} sx={{ mb: 1 }}>Additional products used</Typography>
            <ItemList items={usage} />
          </Box>
        )}

        <Divider />
        <Box sx={{ ...panelSx, bgcolor: 'soft.main' }}>
          <Grid columns={3} gap={1.5}>
            <Detail label="Price">{app.money(r.price)}</Detail>
            <Detail label="Discount">{app.money(r.discount)}</Detail>
            <Detail label="Tip">{app.money(r.tip)}</Detail>
            <Detail label="Total"><strong>{app.money(total)}</strong></Detail>
            <Detail label="Deposit">{app.money(deposit)}</Detail>
            <Detail label="Balance after deposit">{app.money(round(total - deposit))}</Detail>
            <Detail label="Payment method">{r.paymentMethod}</Detail>
            <Detail label="Category">{r.categoryName}</Detail>
          </Grid>
        </Box>
        {r.notes && <Detail label="Notes">{r.notes}</Detail>}
        {photos.length > 0 && (
          <Box>
            <Typography variant="h6" sx={{ mb: 1.5, fontSize: 18 }}>Before and after photos</Typography>
            <PhotoGallery photos={photos} editable={false} compact />
          </Box>
        )}
      </Stack>
    </FormDialog>
  );
}

function FormulaView({ formula: f, index }) {
  return (
    <Box sx={panelSx}>
      <Typography fontWeight={600} sx={{ mb: 1.5 }}>{f.name || `Bowl ${index + 1}`}</Typography>
      <ItemList items={f.items || []} />
      <Divider sx={{ my: 1.5 }} />
      <Grid columns={3} gap={1.5}>
        <Detail label="Developer">{[f.developerBrand, f.developerVolume].filter(Boolean).join(' ')}</Detail>
        <Detail label="Mixing ratio">{f.mixingRatio}</Detail>
        <Detail label="Lightener">{f.lightener}</Detail>
        <Detail label="Processing time">{f.processingTime !== '' && f.processingTime != null ? `${f.processingTime} min` : ''}</Detail>
        <Detail label="Heat used">{f.heat ? 'Yes' : 'No'}</Detail>
        <Detail label="Placement">{f.placement}</Detail>
        <Detail label="Number of foils">{f.foils ?? ''}</Detail>
      </Grid>
    </Box>
  );
}

export function ReceiptView({ recordId, paymentId, onClose }) {
  const app = useApp();
  const [busy, setBusy] = useState('');
  const receipt = useMemo(
    () => buildReceipt(app.data, app.settings, { recordId, paymentId }),
    [app.data, app.settings, recordId, paymentId],
  );

  if (!receipt) {
    return <FormDialog title="Receipt" onClose={onClose} hideSubmit><Empty title="This receipt is no longer available" /></FormDialog>;
  }

  const deliver = async (format, share) => {
    setBusy(`${format}-${share}`);
    try {
      const result = await deliverReceipt(receipt, app.money, format, share);
      if (result === 'downloaded') app.notify(format === 'pdf' ? 'PDF receipt downloaded' : 'Receipt image downloaded');
      if (result === 'shared') app.notify('Receipt shared');
    } catch (error) {
      app.notify(error.message || 'The receipt could not be created. Please try again.', 'error');
    } finally {
      setBusy('');
    }
  };

  const Line = ({ label, value, strong = false, secondary }) => (
    <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ py: 0.5 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" fontWeight={strong ? 700 : 400} sx={{ overflowWrap: 'anywhere' }}>{label}</Typography>
        {secondary && <Typography variant="caption" color="text.secondary">{secondary}</Typography>}
      </Box>
      <Typography variant="body2" fontWeight={strong ? 700 : 500} sx={{ flexShrink: 0 }}>{value}</Typography>
    </Stack>
  );

  return (
    <FormDialog title="Receipt" onClose={onClose} hideSubmit maxWidth="sm">
      <Stack spacing={2}>
        <Box sx={{ border: 1, borderColor: 'divider', borderRadius: '16px', overflow: 'hidden', bgcolor: 'background.paper' }}>
          <Box sx={{ bgcolor: '#7D493C', color: '#FFF9F3', textAlign: 'center', px: 2.5, py: 3 }}>
            <Typography sx={{ fontFamily: '"Playfair Display", Georgia, serif', fontSize: 32, fontWeight: 600, overflowWrap: 'anywhere' }}>
              {receipt.business.name}
            </Typography>
            {receipt.business.lines.map((line, i) => (
              <Typography key={i} variant="body2" sx={{ opacity: 0.9, overflowWrap: 'anywhere' }}>{line}</Typography>
            ))}
          </Box>
          <Stack spacing={2} divider={<Divider flexItem />} sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid columns={2}>
              <Detail label="Receipt number">{receipt.number}</Detail>
              <Detail label="Date">{[receipt.date, receipt.time].filter(Boolean).join(' · ')}</Detail>
            </Grid>
            <Box>
              <Typography variant="caption" color="text.secondary">Client</Typography>
              <Typography fontWeight={600}>{receipt.client.name}</Typography>
              {[receipt.client.phone, receipt.client.email].filter(Boolean).map((v) => (
                <Typography key={v} variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{v}</Typography>
              ))}
            </Box>
            <Box>
              {receipt.items.map((item, i) => <Line key={i} label={item.name} secondary={item.description} value={app.money(item.amount)} />)}
            </Box>
            <Box>
              <Line label="Price" value={app.money(receipt.price)} />
              <Line label="Discount" value={receipt.discount ? `-${app.money(receipt.discount)}` : app.money(0)} />
              <Line label="Tip" value={app.money(receipt.tip)} />
              <Divider sx={{ my: 1 }} />
              <Line label={receipt.isDeposit ? 'Estimated appointment total' : 'Total'} value={app.money(receipt.total)} strong />
              <Line label="Deposit" value={app.money(receipt.deposit)} />
              <Line label={receipt.isDeposit ? 'Remaining balance' : 'Balance after deposit'} value={app.money(receipt.balance)} strong />
            </Box>
            <Box>
              <Detail label="Payment method">{receipt.paymentMethod}</Detail>
              {receipt.deposit > 0 && receipt.depositMethods && (
                <Box sx={{ mt: 1 }}><Detail label="Deposit payment method">{receipt.depositMethods}</Detail></Box>
              )}
              {receipt.notes && <Box sx={{ mt: 1 }}><Detail label="Notes">{receipt.notes}</Detail></Box>}
            </Box>
            {receipt.business.footer && (
              <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', fontFamily: '"Playfair Display", serif' }}>
                {receipt.business.footer}
              </Typography>
            )}
          </Stack>
        </Box>
        <Grid columns={2} gap={1}>
          <Button variant="contained" startIcon={<ShareOutlined />} disabled={Boolean(busy)} onClick={() => deliver('pdf', true)}>Share PDF</Button>
          <Button variant="contained" startIcon={<ShareOutlined />} disabled={Boolean(busy)} onClick={() => deliver('png', true)}>Share image</Button>
          <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={Boolean(busy)} onClick={() => deliver('pdf', false)}>Download PDF</Button>
          <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={Boolean(busy)} onClick={() => deliver('png', false)}>Download image</Button>
        </Grid>
      </Stack>
    </FormDialog>
  );
}
