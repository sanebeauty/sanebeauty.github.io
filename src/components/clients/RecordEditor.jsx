import React, { useState } from 'react';
import {
  Alert, Box, Button, Chip, MenuItem, Stack, TextField, Typography, Divider,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import { useApp } from '../../context.jsx';
import {
  ClientPicker, Empty, Fields, FormDialog, Grid, validateFields,
} from '../common.jsx';
import { PAYMENT_METHODS } from '../../lib/constants.js';
import {
  deleteServiceRecord, findById, saveServiceRecord, serviceSnapshot, sorted, usageInUnits,
} from '../../lib/domain.js';
import { BILL_BY_INVOICE, findInvoice } from '../../lib/invoices.js';
import { num, round, sum, formatDuration } from '../../lib/utils.js';
import { PhotoGallery, SafetyWarnings, dateValidator, panelSx, removeDraft } from './shared.jsx';
import {
  DETAIL_FIELDS, FORMULA_FIELDS, FormulaEditor, ProductUsage, kindLabel, newItem, recordKinds,
} from './recordDetails.jsx';
import {
  copyRecord, getDeposits, initialRecord, makeCustomService, recordTitle, sortRecordsDesc, suggestDetails,
} from './recordState.js';

function Heading({ children, subtitle }) {
  return (
    <Box>
      <Typography variant="h6" component="h3" sx={{ fontSize: 19 }}>{children}</Typography>
      {subtitle && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3 }}>{subtitle}</Typography>}
    </Box>
  );
}

export default function RecordEditor(props) {
  const [initial] = useInitial(props);
  if (initial.error) {
    return (
      <FormDialog title="Service record" onClose={props.onClose} hideSubmit>
        <Empty title={initial.error} />
      </FormDialog>
    );
  }
  return <Editor {...props} initial={initial} />;
}

function useInitial(props) {
  const app = useApp();
  return useState(() => {
    const state = initialRecord(app.data, props);
    if (!state.error) {
      state.record.details = state.record.details || {};
      state.record.services = state.record.services || [];
    }
    return state;
  });
}

function Editor({ initial, onClose, repeatId }) {
  const app = useApp();
  const { data } = app;
  // An appointment that already has an invoice is paid through that invoice.
  const invoiced = !initial.record.id && findInvoice(data, { appointmentId: initial.record.appointmentId });
  const [record, setRecord] = useState(() => (
    invoiced ? { ...initial.record, paymentMethod: BILL_BY_INVOICE } : initial.record
  ));
  const [formulas, setFormulas] = useState(initial.formulas);
  const [usage, setUsage] = useState(initial.usage);
  const [photos, setPhotos] = useState(initial.photos);
  const [errors, setErrors] = useState({});
  const [formulaErrors, setFormulaErrors] = useState({});
  const [showAll, setShowAll] = useState(() => new Set(initial.record.services.map((s) => s.categoryId)).size > 1);
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState({ name: '', price: '', duration: '' });
  const [customErrors, setCustomErrors] = useState({});
  const [repeatChoice, setRepeatChoice] = useState('');
  const [copiedFrom, setCopiedFrom] = useState(repeatId || '');

  const editing = Boolean(record.id);
  const kinds = recordKinds(data, record);
  const categories = sorted(data.categories);
  const appointment = findById(data.appointments, record.appointmentId);
  const deposits = getDeposits(data, record);
  const deposit = sum(deposits, (p) => p.amount);
  const total = round(num(record.price) - num(record.discount) + num(record.tip));
  const remaining = round(total - deposit);

  const previous = sortRecordsDesc(data.service_records.filter((r) => r.clientId === record.clientId && r.id !== record.id));
  const matchingPrevious = record.categoryId
    ? previous.find((r) => r.categoryId === record.categoryId || (r.services || []).some((s) => s.categoryId === record.categoryId))
    : null;
  const repeatSource = findById(previous, repeatChoice) || matchingPrevious || previous[0];

  const updateRecord = (updater) => setRecord((prev) => (typeof updater === 'function' ? updater(prev) : updater));

  const categoryOptions = categories
    .filter((c) => !c.hidden || c.id === record.categoryId)
    .map((c) => ({ value: c.id, label: c.name }));
  if (record.categoryId && !categoryOptions.some((c) => c.value === record.categoryId)) {
    categoryOptions.push({ value: record.categoryId, label: record.categoryName || 'Previous category' });
  }

  const paymentOptions = [
    ...new Set([...PAYMENT_METHODS, record.paymentMethod].filter((m) => m && m !== BILL_BY_INVOICE)),
    { value: BILL_BY_INVOICE, label: 'Bill by invoice (pay later)' },
  ];

  const mainFields = [
    { name: 'date', label: 'Date', type: 'date', required: true, validate: dateValidator },
    {
      name: 'time', label: 'Time', type: 'time',
      validate: (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? '' : 'Enter a valid time.'),
    },
    { name: 'categoryId', label: 'Primary category', type: 'select', required: true, options: categoryOptions, full: true },
  ];

  const paymentFields = [
    { name: 'price', label: 'Price charged', type: 'number', required: true, min: 0, step: '0.01' },
    {
      name: 'discount', label: 'Discount', type: 'number', min: 0, step: '0.01',
      validate: (v, values) => (num(v) > num(values.price) ? 'The discount cannot exceed the price.' : ''),
    },
    { name: 'tip', label: 'Tip', type: 'number', min: 0, step: '0.01' },
    {
      name: 'paymentMethod', label: 'Payment method', type: 'select', required: true, options: paymentOptions, disabled: Boolean(invoiced),
      helper: invoiced ? `Paid through invoice ${invoiced.number}.` : record.paymentMethod === BILL_BY_INVOICE ? 'Record payments on the invoice.' : '',
    },
    {
      name: 'duration', label: 'Duration (minutes)', type: 'number', required: true, min: 1,
    },
  ];

  const changeMain = (updater) => {
    setRecord((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next.categoryId !== prev.categoryId) {
        const c = findById(data.categories, next.categoryId);
        next.categoryName = c?.name || '';
        next.kind = c?.kind || 'other';
      }
      return next;
    });
  };

  const addServices = (prev, added) => {
    const services = [...prev.services, ...added];
    let next = {
      ...prev,
      services,
      price: round(num(prev.price) + sum(added, (s) => s.price)),
      duration: num(prev.duration) + sum(added, (s) => s.duration),
    };
    if (!next.categoryId && added[0]) {
      next = { ...next, categoryId: added[0].categoryId, categoryName: added[0].categoryName, kind: added[0].kind };
    }
    next.details = suggestDetails(data, next, added);
    return next;
  };

  const toggleService = (service) => {
    setRecord((prev) => {
      const index = prev.services.findIndex((s) => s.serviceId === service.id);
      if (index < 0) return addServices(prev, [serviceSnapshot(data, service)]);
      return removeService(prev, index);
    });
  };

  const removeService = (prev, index) => {
    const removed = prev.services[index];
    const services = prev.services.filter((_, i) => i !== index);
    const price = Math.max(0, round(num(prev.price) - num(removed.price)));
    const duration = Math.max(0, num(prev.duration) - num(removed.duration));
    return {
      ...prev, services,
      price: services.length ? price : '',
      duration: services.length ? duration : '',
    };
  };

  const customFields = [
    { name: 'name', label: 'Custom service name', required: true, full: true },
    { name: 'price', label: 'Price', type: 'number', required: true, min: 0 },
    { name: 'duration', label: 'Duration (minutes)', type: 'number', required: true, min: 1 },
  ];

  const addCustom = () => {
    const errs = validateFields(customFields, custom);
    setCustomErrors(errs);
    if (!record.categoryId) {
      setErrors((prev) => ({ ...prev, categoryId: 'Choose a category first.' }));
      return;
    }
    if (Object.keys(errs).length) return;
    setRecord((prev) => addServices(prev, [makeCustomService(data, prev.categoryId, custom.name, custom.price, custom.duration)]));
    setCustom({ name: '', price: '', duration: '' });
    setCustomOpen(false);
  };

  const repeat = async () => {
    if (!repeatSource) return;
    if (editing) {
      app.open('recordForm', { repeatId: repeatSource.id });
      return;
    }
    const hasContent = !record.appointmentId && (record.services.length > 0 || formulas.length > 0 || usage.length > 0);
    if (hasContent) {
      const ok = await app.confirm({
        title: 'Copy previous service?',
        message: 'The current service details, formulas and product usage will be replaced with the previous visit.',
        confirmText: 'Copy previous service',
      });
      if (!ok) return;
    }
    const copied = copyRecord(data, repeatSource.id);
    if (!copied) return;
    if (record.appointmentId) {
      const previousKinds = recordKinds(data, copied.record);
      const currentKinds = recordKinds(data, record);
      const sameKinds = previousKinds.length === currentKinds.length && previousKinds.every((k) => currentKinds.includes(k));
      setRecord((prev) => {
        const missing = sameKinds ? [] : copied.record.services.filter((s) => !currentKinds.includes(s.kind || 'other'));
        const next = missing.length ? addServices(prev, structuredClone(missing)) : prev;
        return {
          ...next,
          details: { ...next.details, ...copied.record.details },
          notes: copied.record.notes || prev.notes,
        };
      });
      if (!sameKinds) {
        app.notify('Services from the previous visit were added for categories missing from this appointment. Check the selected services, price and duration.', 'info');
      }
    } else {
      setRecord(copied.record);
    }
    setFormulas(copied.formulas);
    setUsage(copied.usage);
    setCopiedFrom(repeatSource.id);
    setErrors({});
    setFormulaErrors({});
    if (new Set(copied.record.services.map((s) => s.categoryId)).size > 1) setShowAll(true);
  };

  const changeClient = (clientId) => {
    setRecord((prev) => ({ ...prev, clientId }));
    setRepeatChoice('');
  };

  const visibleServices = sorted(data.services).filter((s) => {
    if (s.active === false || s.hidden) return false;
    const c = findById(data.categories, s.categoryId);
    if (c?.hidden) return false;
    return showAll || !record.categoryId || s.categoryId === record.categoryId;
  });

  const validateItem = (item, result) => {
    const e = {};
    if (!item.productId && !String(item.brand || '').trim() && !String(item.shade || '').trim()) {
      e.brand = 'Choose an inventory product or enter a brand.';
    }
    if (item.amount === '' || item.amount == null || !Number.isFinite(Number(item.amount)) || Number(item.amount) <= 0) {
      e.amount = 'Enter an amount greater than zero.';
    }
    const p = findById(data.products, item.productId);
    if (p) {
      if (p.unit === 'unit' && item.unit !== 'unit') e.unit = 'Use inventory units for this product.';
      else if (['g', 'ml'].includes(p.unit) && item.unit !== p.unit && item.unit !== 'unit') {
        e.unit = `Use ${p.unit} or units for this product.`;
      }
    }
    if (Object.keys(e).length) result[item.id] = e;
  };

  const submit = async () => {
    const errs = validateFields([...mainFields, ...paymentFields], record);
    if (!record.clientId || !findById(data.clients, record.clientId)) errs.clientId = 'Choose a client.';
    if (!record.services.length) errs.services = 'Choose at least one service.';
    if (customOpen && (custom.name || custom.price !== '' || custom.duration !== '')) {
      errs.services = 'Add the custom service to this visit, or cancel the custom service entry.';
    }
    if (deposit > total) errs.price = 'The total cannot be less than the deposit already paid.';

    const fe = {};
    for (const kind of kinds) {
      Object.assign(errs, validateFields(DETAIL_FIELDS[kind] || [], record.details || {}));
    }
    const chemical = kinds.includes('chemical');
    if (chemical) {
      formulas.forEach((f) => {
        const e = validateFields(FORMULA_FIELDS, { ...f, heat: f.heat ? 'yes' : 'no' });
        if (f.foils !== '' && f.foils != null && !Number.isInteger(Number(f.foils))) {
          e.foils = 'Enter a whole number of foils.';
        }
        if (Object.keys(e).length) fe[f.id] = e;
        (f.items || []).forEach((i) => validateItem(i, fe));
      });
    }
    usage.forEach((i) => validateItem(i, fe));
    setErrors(errs);
    setFormulaErrors(fe);
    if (Object.keys(errs).length || Object.keys(fe).length) {
      throw new Error('Please correct the highlighted fields before saving.');
    }
    if (!chemical && formulas.length) {
      throw new Error('This visit contains color formulas. Add a hair chemical service or remove the formulas before saving.');
    }

    const normalizeItem = (i) => ({ ...i, amount: Number(i.amount) });
    const payload = {
      record: {
        ...record,
        price: Number(record.price),
        discount: num(record.discount),
        tip: num(record.tip),
        duration: Number(record.duration),
        details: { ...record.details },
      },
      formulas: chemical ? formulas.map((f) => ({
        ...f,
        processingTime: f.processingTime === '' || f.processingTime == null ? '' : Number(f.processingTime),
        foils: num(f.foils),
        heat: Boolean(f.heat),
        items: (f.items || []).map(normalizeItem),
      })) : [],
      usage: usage.map(normalizeItem),
      photos,
    };

    const saved = await app.run((tx) => {
      if (record.id && !tx.get('service_records', record.id)) throw new Error('This service record no longer exists.');
      if (record.appointmentId) {
        const a = tx.get('appointments', record.appointmentId);
        if (a && a.clientId !== record.clientId) throw new Error('The client must match the linked appointment.');
      }
      // Preserve photos added to this record elsewhere while the form was open.
      if (record.id) {
        const originalIds = new Set(initial.photos.map((p) => p.id));
        const currentIds = new Set(payload.photos.map((p) => p.id));
        const extra = tx.find('photos', (p) => p.recordId === record.id && !originalIds.has(p.id) && !currentIds.has(p.id));
        payload.photos = [...payload.photos, ...extra];
      }
      return saveServiceRecord(tx, payload);
    }, { message: editing ? 'Service record updated' : record.paymentMethod === BILL_BY_INVOICE && !invoiced ? 'Service record and invoice saved' : 'Service record saved', throwError: true });
    if (saved) onClose();
  };

  const deleteRecord = async () => {
    const ok = await app.remove((tx) => deleteServiceRecord(tx, record.id), {
      title: 'Delete service record?',
      message: 'This visit, its photos and its service payment will be deleted. Used products will be returned to inventory.',
      success: 'Service record deleted',
    });
    if (ok) onClose();
  };

  // Compare inventory use with stock, accounting for products already consumed by this record.
  const stockWarnings = [];
  const consumed = new Map();
  const allItems = [...(kinds.includes('chemical') ? formulas.flatMap((f) => f.items || []) : []), ...usage];
  allItems.forEach((i) => {
    const p = findById(data.products, i.productId);
    if (p) consumed.set(p.id, (consumed.get(p.id) || 0) + usageInUnits(p, i.amount, i.unit));
  });
  consumed.forEach((amount, productId) => {
    const p = findById(data.products, productId);
    const restored = record.id
      ? data.formula_items.filter((i) => i.recordId === record.id && i.productId === productId)
        .reduce((a, i) => a + usageInUnits(p, i.amount, i.unit), 0)
      : 0;
    if (amount > num(p.quantity) + restored + 0.00001) {
      stockWarnings.push([p.brand, p.line, p.shade].filter(Boolean).join(' '));
    }
  });

  const groupedCategories = [...new Set(visibleServices.map((s) => s.categoryId))];

  return (
    <FormDialog
      title={editing ? 'Edit service record' : copiedFrom ? 'Repeat service' : 'New service record'}
      onClose={onClose}
      onSubmit={submit}
      maxWidth="md"
      submitLabel={editing ? 'Save changes' : 'Save service record'}
      deleteAction={editing && <Button color="error" onClick={deleteRecord}>Delete</Button>}
    >
      <Stack spacing={3}>
        <Stack spacing={2}>
          <ClientPicker value={record.clientId || ''} onChange={changeClient} error={errors.clientId}
            disabled={Boolean(record.appointmentId)} />
          {record.clientId && <SafetyWarnings clientId={record.clientId} chemical={kinds.includes('chemical') || !record.categoryId} showPassed />}
          {record.clientId && findById(data.clients, record.clientId)?.notes && (
            <Alert severity="info"><strong>Client preferences:</strong> {findById(data.clients, record.clientId).notes}</Alert>
          )}

          {previous.length > 0 && (
            <Box sx={{ ...panelSx, bgcolor: 'soft.main' }}>
              <Stack spacing={1.5}>
                <Button variant="contained" startIcon={<ContentCopyOutlined />} onClick={repeat} sx={{ alignSelf: { xs: 'stretch', sm: 'flex-start' } }}>
                  Repeat last formula/service
                </Button>
                {repeatSource && (
                  <Typography variant="body2" color="text.secondary">
                    {app.date(repeatSource.date)} · {recordTitle(repeatSource)}
                  </Typography>
                )}
                {previous.length > 1 && (
                  <TextField select label="Previous visit to copy" value={repeatChoice} onChange={(e) => setRepeatChoice(e.target.value)}>
                    <MenuItem value="">Most recent matching visit</MenuItem>
                    {previous.map((r) => (
                      <MenuItem key={r.id} value={r.id}>{app.date(r.date)} · {recordTitle(r)}</MenuItem>
                    ))}
                  </TextField>
                )}
              </Stack>
            </Box>
          )}
          {copiedFrom && <Alert severity="success">Previous service details copied. Review them before saving this new visit.</Alert>}
          {appointment && (
            <Alert severity="info">
              Linked to the appointment on {app.date(appointment.date)} at {app.time(appointment.time)}. Saving this record will mark the appointment as completed.
            </Alert>
          )}
          <Fields fields={mainFields} values={record} onChange={changeMain} errors={errors} />
        </Stack>

        <Stack spacing={1.5}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} useFlexGap flexWrap="wrap">
            <Heading>Services done</Heading>
            <Button size="small" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show selected category' : 'Show all categories'}</Button>
          </Stack>
          {record.services.length > 0 && (
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {record.services.map((s, i) => (
                <Chip key={`${s.serviceId || 'custom'}-${i}`} color="primary" label={`${s.name} · ${app.money(s.price)}`}
                  onDelete={() => setRecord((prev) => removeService(prev, i))} sx={{ height: 38, maxWidth: '100%' }} />
              ))}
            </Stack>
          )}
          {errors.services && <Alert severity="error">{errors.services}</Alert>}
          <Box sx={{ ...panelSx, maxHeight: 320, overflowY: 'auto' }}>
            <Stack spacing={1.5}>
              {groupedCategories.map((categoryId) => (
                <Box key={categoryId}>
                  {(showAll || !record.categoryId) && (
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
                      {findById(data.categories, categoryId)?.name || 'Other'}
                    </Typography>
                  )}
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                    {visibleServices.filter((s) => s.categoryId === categoryId).map((s) => {
                      const selected = record.services.some((x) => x.serviceId === s.id);
                      return (
                        <Chip key={s.id} label={`${s.name} · ${app.money(s.price)}`}
                          onClick={() => toggleService(s)} color={selected ? 'primary' : 'default'}
                          variant={selected ? 'filled' : 'outlined'} aria-pressed={selected}
                          sx={{ height: 'auto', minHeight: 40, maxWidth: '100%', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.75 } }} />
                      );
                    })}
                  </Stack>
                </Box>
              ))}
              {!visibleServices.length && <Typography variant="body2" color="text.secondary">No services are available in this category. You can add a custom service.</Typography>}
            </Stack>
          </Box>
          {customOpen ? (
            <Box sx={panelSx}>
              <Stack spacing={1.5}>
                <Fields fields={customFields} values={custom} onChange={setCustom} errors={customErrors} />
                <Stack direction="row" spacing={1}>
                  <Button variant="contained" onClick={addCustom}>Add to visit</Button>
                  <Button color="inherit" onClick={() => { setCustomOpen(false); setCustom({ name: '', price: '', duration: '' }); setCustomErrors({}); }}>Cancel</Button>
                </Stack>
              </Stack>
            </Box>
          ) : (
            <Box><Button startIcon={<Add />} onClick={() => setCustomOpen(true)}>Add custom service</Button></Box>
          )}
        </Stack>

        {kinds.filter((k) => (DETAIL_FIELDS[k] || []).length > 0).map((kind) => (
          <Stack key={kind} spacing={2}>
            <Divider />
            <Heading>{kindLabel(kind)}</Heading>
            {kind === 'chemical' ? (
              <>
                <Fields fields={DETAIL_FIELDS.chemical.slice(0, 3)} values={record.details} errors={errors}
                  onChange={(updater) => setRecord((prev) => ({ ...prev, details: typeof updater === 'function' ? updater(prev.details) : updater }))} />
                <FormulaEditor formulas={formulas} setFormulas={setFormulas} errors={formulaErrors} />
                <Fields fields={DETAIL_FIELDS.chemical.slice(3)} values={record.details} errors={errors}
                  onChange={(updater) => setRecord((prev) => ({ ...prev, details: typeof updater === 'function' ? updater(prev.details) : updater }))} />
              </>
            ) : (
              <Fields fields={DETAIL_FIELDS[kind]} values={record.details} errors={errors}
                onChange={(updater) => setRecord((prev) => ({ ...prev, details: typeof updater === 'function' ? updater(prev.details) : updater }))} />
            )}
            {kind === 'makeup' && <Typography variant="body2" color="text.secondary">Add photos of the makeup look in the before and after photos section below.</Typography>}
          </Stack>
        ))}

        {!kinds.includes('chemical') && formulas.length > 0 && (
          <Alert severity="warning" action={
            <Button color="inherit" onClick={() => removeDraft(app, 'Remove color formulas?', () => setFormulas([]))}>Remove</Button>
          }>
            This visit still contains color formulas, but no hair chemical service is selected.
          </Alert>
        )}

        <Stack spacing={1.5}>
          <Divider />
          <Heading subtitle="Selected inventory products are deducted automatically when you save.">Additional products used</Heading>
          {usage.map((item, i) => (
            <ProductUsage key={item.id} item={item} general label={`Product ${i + 1}`} errors={formulaErrors[item.id] || {}}
              onChange={(next) => setUsage((list) => list.map((x) => (x.id === item.id ? next : x)))}
              onDelete={() => removeDraft(app, 'Remove this product?', () => setUsage((list) => list.filter((x) => x.id !== item.id)))} />
          ))}
          <Box>
            <Button variant="outlined" startIcon={<Add />} onClick={() => setUsage((list) => [...list, newItem('product')])}>Add product</Button>
          </Box>
          {stockWarnings.length > 0 && <Alert severity="warning">Not enough inventory for: {stockWarnings.join(', ')}.</Alert>}
        </Stack>

        <Stack spacing={1.5}>
          <Divider />
          <Heading>Payment and duration</Heading>
          <Fields fields={paymentFields} values={record} onChange={updateRecord} errors={errors} />
          <Box sx={{ ...panelSx, bgcolor: 'soft.main' }}>
            <Grid columns={2} gap={1.5}>
              {[
                ['Price', app.money(record.price)],
                ['Discount', app.money(record.discount)],
                ['Tip', app.money(record.tip)],
                ['Total', app.money(total)],
                ['Deposit paid', app.money(deposit)],
                ['Remaining balance', app.money(remaining)],
              ].map(([label, value], i) => (
                <Box key={label}>
                  <Typography variant="caption" color="text.secondary">{label}</Typography>
                  <Typography fontWeight={i === 3 || i === 5 ? 700 : 500} color={i === 5 ? 'primary.main' : 'text.primary'}>{value}</Typography>
                </Box>
              ))}
            </Grid>
            {num(record.duration) > 0 && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>Duration: {formatDuration(record.duration)}</Typography>}
          </Box>
          <TextField label="Notes" multiline minRows={3} value={record.notes || ''}
            onChange={(e) => setRecord((prev) => ({ ...prev, notes: e.target.value }))} />
        </Stack>

        <Stack spacing={1.5}>
          <Divider />
          <Heading>Before and after photos</Heading>
          <PhotoGallery compact photos={photos}
            onAdd={(p) => setPhotos((list) => [...list, { ...p, date: record.date }])}
            onDelete={(p) => removeDraft(app, 'Delete this photo?', () => setPhotos((list) => list.filter((x) => x.id !== p.id)))} />
        </Stack>
      </Stack>
    </FormDialog>
  );
}
