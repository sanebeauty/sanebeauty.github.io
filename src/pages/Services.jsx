import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, Chip, FormControlLabel, IconButton, Menu, MenuItem,
  Stack, Switch, TextField, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DragIndicator from '@mui/icons-material/DragIndicator';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import ArrowDownward from '@mui/icons-material/ArrowDownward';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
import HistoryIcon from '@mui/icons-material/History';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ExpandLess from '@mui/icons-material/ExpandLess';
import MoreVert from '@mui/icons-material/MoreVert';
import PriceChangeOutlined from '@mui/icons-material/PriceChangeOutlined';
import {
  DndContext, PointerSensor, TouchSensor, KeyboardSensor, closestCenter, useSensor, useSensors,
} from '@dnd-kit/core';
import {
  SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useApp } from '../context.jsx';
import { PageHeader, Empty, Grid, SearchField, Fields, validateFields, FormDialog } from '../components/common.jsx';
import { CATEGORY_KINDS } from '../lib/constants.js';
import { saveService, deleteService, deleteCategory, sorted } from '../lib/domain.js';
import { uid, num, round, formatDuration } from '../lib/utils.js';

// Touch gestures use the delayed touch sensor so the page can still scroll.
class MouseAndPenSensor extends PointerSensor {
  static activators = [{
    eventName: 'onPointerDown',
    handler: ({ nativeEvent: event }, options = {}) => {
      if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return false;
      options.onActivation?.({ event });
      return true;
    },
  }];
}

const priceLabel = (app, price, startingFrom) => `${startingFrom ? 'From ' : ''}${app.money(price)}`;
const nextOrder = (list) => (list.length ? Math.max(...list.map((x) => num(x.order))) + 1 : 0);
const isBlank = (v) => v === '' || v == null || (typeof v === 'string' && !v.trim());

function check(fields, values, setErrors, extra = {}) {
  const errors = { ...validateFields(fields, values), ...extra };
  setErrors(errors);
  if (Object.keys(errors).length) throw new Error('Please correct the highlighted fields.');
}

function PriceHistory({ serviceId, onClose }) {
  const app = useApp();
  const service = app.data.services.find((s) => s.id === serviceId);
  const history = app.data.service_price_history
    .filter((h) => h.serviceId === serviceId)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return (
    <FormDialog title={`Price history${service ? ` — ${service.name}` : ''}`} onClose={onClose} hideSubmit>
      {!history.length ? <Empty title="No price changes recorded" /> : (
        <Stack spacing={1.5}>
          {history.map((h) => {
            const change = h.oldPrice == null ? null : round(num(h.newPrice) - num(h.oldPrice));
            return (
              <Box key={h.id} sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: '16px' }}>
                <Stack direction="row" justifyContent="space-between" spacing={1} useFlexGap flexWrap="wrap">
                  <Typography fontWeight={600}>
                    {h.oldPrice == null
                      ? priceLabel(app, h.newPrice, h.newStartingFrom)
                      : `${priceLabel(app, h.oldPrice, h.oldStartingFrom)} → ${priceLabel(app, h.newPrice, h.newStartingFrom)}`}
                  </Typography>
                  {change != null && change !== 0 && (
                    <Typography variant="body2" color={change > 0 ? 'success.main' : 'error.main'}>
                      {change > 0 ? '+' : '−'}{app.money(Math.abs(change))}
                    </Typography>
                  )}
                </Stack>
                <Typography variant="body2" sx={{ mt: 0.5 }}>{h.reason || 'Price updated'}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {app.date(h.date)}
                  {h.date?.includes('T') && ` · ${new Date(h.date).toLocaleTimeString('en-US', {
                    hour: 'numeric', minute: '2-digit', hour12: app.settings.timeFormat !== '24',
                  })}`}
                  {service && h.serviceName && h.serviceName !== service.name ? ` · ${h.serviceName}` : ''}
                </Typography>
              </Box>
            );
          })}
        </Stack>
      )}
    </FormDialog>
  );
}

function useDelete() {
  const app = useApp();
  const removeService = (service) => app.remove((tx) => deleteService(tx, service.id), {
    title: `Delete ${service.name}?`,
    message: 'This service and its price history will be deleted. Existing appointments and service records keep their saved service details. You can undo this action immediately afterward.',
    success: 'Service deleted',
  });
  const removeCategory = (category) => {
    const count = app.data.services.filter((s) => s.categoryId === category.id).length;
    return app.remove((tx) => deleteCategory(tx, category.id), {
      title: `Delete ${category.name}?`,
      message: `This category${count ? ` and its ${count} service${count === 1 ? '' : 's'}, including their price history,` : ''} will be deleted. Existing appointments and service records keep their saved details. You can undo this action immediately afterward.`,
      success: 'Category deleted',
    });
  };
  return { removeService, removeCategory };
}

export function CategoryForm({ id, onClose }) {
  const app = useApp();
  const existing = app.data.categories.find((c) => c.id === id);
  const { removeCategory } = useDelete();
  const [values, setValues] = useState(() => ({
    name: existing?.name || '',
    kind: existing?.kind || 'other',
    hidden: Boolean(existing?.hidden),
  }));
  const [errors, setErrors] = useState({});
  const fields = [
    { name: 'name', label: 'Category name', required: true, full: true, autoFocus: true },
    { name: 'kind', label: 'Service type', type: 'select', required: true, options: CATEGORY_KINDS, full: true },
    { name: 'hidden', label: 'Hide this category and its services from booking', type: 'switch', full: true },
  ];

  if (id && !existing) {
    return <FormDialog title="Category" onClose={onClose} hideSubmit><Alert severity="info">This category no longer exists.</Alert></FormDialog>;
  }

  const submit = async () => {
    const name = values.name.trim();
    const duplicate = app.data.categories.some((c) => c.id !== id && c.name.trim().toLowerCase() === name.toLowerCase());
    check(fields, values, setErrors, duplicate ? { name: 'A category with this name already exists.' } : {});
    await app.run((tx) => {
      const current = id ? tx.get('categories', id) : null;
      if (id && !current) throw new Error('This category no longer exists.');
      if (tx.all('categories').some((c) => c.id !== id && c.name.trim().toLowerCase() === name.toLowerCase())) {
        throw new Error('A category with this name already exists.');
      }
      return tx.put('categories', {
        ...(current || {}),
        id: id || uid(),
        name,
        kind: values.kind,
        hidden: Boolean(values.hidden),
        order: current ? current.order ?? 0 : nextOrder(tx.all('categories')),
      });
    }, { message: id ? 'Category updated' : 'Category added', throwError: true });
    onClose();
  };

  return (
    <FormDialog
      title={id ? 'Edit category' : 'Add category'}
      onClose={onClose}
      onSubmit={submit}
      deleteAction={existing && (
        <Button color="error" onClick={async () => { if (await removeCategory(existing)) onClose(); }}>Delete</Button>
      )}
    >
      <Fields fields={fields} values={values} onChange={setValues} errors={errors} />
    </FormDialog>
  );
}

export function ServiceForm({ id, categoryId, onClose }) {
  const app = useApp();
  const existing = app.data.services.find((s) => s.id === id);
  const { removeService } = useDelete();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [values, setValues] = useState(() => ({
    name: existing?.name || '',
    categoryId: existing?.categoryId || categoryId || sorted(app.data.categories)[0]?.id || '',
    price: existing ? existing.price : '',
    duration: existing ? existing.duration : 30,
    description: existing?.description || '',
    startingFrom: Boolean(existing?.startingFrom),
    active: existing ? existing.active !== false : true,
    hidden: Boolean(existing?.hidden),
    reason: '',
  }));
  const [errors, setErrors] = useState({});
  const categories = sorted(app.data.categories);
  const priceChanged = existing && (
    num(values.price) !== num(existing.price) || Boolean(values.startingFrom) !== Boolean(existing.startingFrom)
  );

  const fields = [
    { name: 'name', label: 'Service name', required: true, full: true, autoFocus: !id },
    {
      name: 'categoryId', label: 'Category', type: 'select', required: true, full: true,
      options: categories.map((c) => ({ value: c.id, label: `${c.name}${c.hidden ? ' (hidden)' : ''}` })),
    },
    { name: 'price', label: `Price (${app.settings.currency || 'USD'})`, type: 'number', required: true, min: 0, step: 0.01 },
    {
      name: 'duration', label: 'Estimated duration (minutes)', type: 'number', required: true, min: 1, max: 1440, step: 1,
      validate: (v) => (Number.isInteger(Number(v)) ? '' : 'Enter the duration in whole minutes.'),
    },
    { name: 'startingFrom', label: 'Starting-from price', type: 'switch', full: true },
    { name: 'description', label: 'Description', type: 'multiline', rows: 3 },
    { name: 'active', label: 'Active — available for booking', type: 'switch' },
    { name: 'hidden', label: 'Hide this service', type: 'switch' },
    { name: 'reason', label: 'Reason for price change (optional)', full: true, show: () => Boolean(priceChanged) },
  ];

  if (id && !existing) {
    return <FormDialog title="Service" onClose={onClose} hideSubmit><Alert severity="info">This service no longer exists.</Alert></FormDialog>;
  }

  const submit = async () => {
    const name = values.name.trim();
    const duplicate = app.data.services.some((s) =>
      s.id !== id && s.categoryId === values.categoryId && s.name.trim().toLowerCase() === name.toLowerCase());
    check(fields, values, setErrors, duplicate ? { name: 'This category already has a service with this name.' } : {});
    await app.run((tx) => {
      const current = id ? tx.get('services', id) : null;
      if (id && !current) throw new Error('This service no longer exists.');
      return saveService(tx, {
        ...(current || {}),
        id: id || uid(),
        name,
        categoryId: values.categoryId,
        price: Number(values.price),
        duration: Number(values.duration),
        description: values.description.trim(),
        startingFrom: Boolean(values.startingFrom),
        active: Boolean(values.active),
        hidden: Boolean(values.hidden),
        order: current && current.categoryId === values.categoryId ? current.order : undefined,
      }, values.reason.trim() || 'Price updated');
    }, { message: id ? 'Service updated' : 'Service added', throwError: true });
    onClose();
  };

  return (
    <>
      <FormDialog
        title={id ? 'Edit service' : 'Add service'}
        onClose={onClose}
        onSubmit={submit}
        deleteAction={existing && (
          <Button color="error" onClick={async () => { if (await removeService(existing)) onClose(); }}>Delete</Button>
        )}
        extraActions={existing && (
          <Button startIcon={<HistoryIcon />} onClick={() => setHistoryOpen(true)}>Price history</Button>
        )}
      >
        <Stack spacing={2}>
          {!categories.length && (
            <Alert severity="info" action={<Button color="inherit" onClick={() => app.open('categoryForm')}>Add category</Button>}>
              Create a category before adding a service.
            </Alert>
          )}
          <Fields fields={fields} values={values} onChange={setValues} errors={errors} />
        </Stack>
      </FormDialog>
      {historyOpen && <PriceHistory serviceId={id} onClose={() => setHistoryOpen(false)} />}
    </>
  );
}

function BulkPriceDialog({ initialCategory = 'all', onClose }) {
  const app = useApp();
  const [values, setValues] = useState({
    categoryId: initialCategory,
    direction: 'increase',
    type: 'percent',
    amount: '',
    rounding: 'none',
    includeUnavailable: true,
    reason: '',
  });
  const [errors, setErrors] = useState({});

  const fields = [
    {
      name: 'categoryId', label: 'Apply to', type: 'select', required: true, full: true,
      options: [
        { value: 'all', label: 'All categories' },
        ...sorted(app.data.categories).map((c) => ({ value: c.id, label: c.name })),
      ],
    },
    {
      name: 'direction', label: 'Change', type: 'select', required: true,
      options: [{ value: 'increase', label: 'Increase prices' }, { value: 'decrease', label: 'Decrease prices' }],
    },
    {
      name: 'type', label: 'Adjustment type', type: 'select', required: true,
      options: [
        { value: 'percent', label: 'Percentage (%)' },
        { value: 'amount', label: `Fixed amount (${app.settings.currency || 'USD'})` },
      ],
    },
    {
      name: 'amount', label: values.type === 'percent' ? 'Percentage' : 'Amount', type: 'number',
      required: true, min: 0, full: true,
      validate: (v) => {
        if (Number(v) <= 0) return 'Enter an amount greater than zero.';
        if (values.direction === 'decrease' && values.type === 'percent' && Number(v) > 100) {
          return 'A percentage decrease cannot exceed 100%.';
        }
        return '';
      },
    },
    {
      name: 'rounding', label: 'Rounding', type: 'select', required: true,
      options: [
        { value: 'none', label: 'Exact amount' },
        { value: 'whole', label: 'Nearest whole unit' },
      ],
    },
    { name: 'includeUnavailable', label: 'Include hidden and inactive services', type: 'switch' },
    { name: 'reason', label: 'Reason (optional)', full: true },
  ];

  const calculate = (service) => {
    const amount = num(values.amount);
    const delta = values.type === 'percent' ? num(service.price) * amount / 100 : amount;
    let result = num(service.price) + (values.direction === 'decrease' ? -delta : delta);
    if (values.rounding === 'whole') result = Math.round(result);
    return round(result);
  };

  const targets = (data) => {
    const categories = new Map(data.categories.map((c) => [c.id, c]));
    return data.services.filter((s) => {
      if (values.categoryId !== 'all' && s.categoryId !== values.categoryId) return false;
      if (!values.includeUnavailable) {
        return s.active !== false && !s.hidden && !categories.get(s.categoryId)?.hidden;
      }
      return true;
    });
  };

  const preview = targets(app.data);
  const hasAmount = !isBlank(values.amount) && Number.isFinite(Number(values.amount)) && Number(values.amount) > 0;
  const negative = hasAmount && preview.some((s) => calculate(s) < 0);

  const submit = async () => {
    check(fields, values, setErrors);
    if (!preview.length) throw new Error('There are no services to update in this selection.');
    if (negative) throw new Error('This change would make some prices negative. Reduce the adjustment.');
    const label = `${values.direction === 'increase' ? 'Increased' : 'Decreased'} by ${
      values.type === 'percent' ? `${Number(values.amount)}%` : app.money(Number(values.amount))
    }`;
    await app.run((tx) => {
      if (values.categoryId !== 'all' && !tx.get('categories', values.categoryId)) {
        throw new Error('This category no longer exists.');
      }
      const list = targets(tx.data);
      if (!list.length) throw new Error('There are no services to update in this selection.');
      list.forEach((s) => {
        const price = calculate(s);
        if (!Number.isFinite(price) || price < 0) {
          throw new Error(`The new price for ${s.name} would be invalid. Reduce the adjustment.`);
        }
        if (price !== num(s.price)) {
          saveService(tx, { ...s, price }, values.reason.trim() || `Bulk update: ${label}`);
        }
      });
    }, { message: 'Prices updated', undo: true, throwError: true });
    onClose();
  };

  return (
    <FormDialog title="Edit multiple prices" onClose={onClose} onSubmit={submit} submitLabel="Apply price changes">
      <Stack spacing={2}>
        <Fields fields={fields} values={values} onChange={setValues} errors={errors} />
        {negative && <Alert severity="error">Some prices would become negative. Reduce the adjustment.</Alert>}
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Preview · {preview.length} service{preview.length === 1 ? '' : 's'}
          </Typography>
          <Box sx={{ maxHeight: 280, overflowY: 'auto', border: 1, borderColor: 'divider', borderRadius: '16px' }}>
            {!preview.length && <Typography color="text.secondary" sx={{ p: 2 }}>No services match this selection.</Typography>}
            {preview.map((s) => (
              <Stack key={s.id} direction="row" justifyContent="space-between" spacing={1}
                sx={{ px: 1.5, py: 1.25, borderBottom: 1, borderColor: 'divider', '&:last-child': { borderBottom: 0 } }}>
                <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{s.name}</Typography>
                <Typography variant="body2" sx={{ textAlign: 'right', flexShrink: 0 }}
                  color={hasAmount && calculate(s) < 0 ? 'error.main' : 'text.primary'}>
                  {app.money(s.price)}{hasAmount ? ` → ${app.money(calculate(s))}` : ''}
                </Typography>
              </Stack>
            ))}
          </Box>
        </Box>
        <Typography variant="caption" color="text.secondary">
          Existing appointments and service records retain the prices saved when they were created.
        </Typography>
      </Stack>
    </FormDialog>
  );
}

function Action({ title, children, onClick, disabled, color = 'default' }) {
  return (
    <Tooltip title={title}>
      <span>
        <IconButton aria-label={title} onClick={onClick} disabled={disabled} color={color} sx={{ width: 44, height: 44 }}>
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

function DragHandle({ attributes, listeners, label }) {
  return (
    <IconButton
      {...attributes}
      {...listeners}
      aria-label={`Drag to reorder ${label}`}
      sx={{ width: 44, height: 44, flexShrink: 0, cursor: 'grab', touchAction: 'manipulation', color: 'text.secondary', '&:active': { cursor: 'grabbing' } }}
    >
      <DragIndicator />
    </IconButton>
  );
}

function useSortableStyle(id, data) {
  const sortable = useSortable({ id, data });
  const { transform, transition, isDragging } = sortable;
  return {
    ...sortable,
    style: {
      transform: CSS.Translate.toString(transform),
      transition,
      position: 'relative',
      zIndex: isDragging ? 10 : 'auto',
      opacity: isDragging ? 0.85 : 1,
    },
  };
}

function ServiceRow({ service, category, index, count, onMove, onHistory, onDelete }) {
  const app = useApp();
  const s = useSortableStyle(`service:${service.id}`, { type: 'service', id: service.id, categoryId: category.id });
  const unavailable = service.hidden || service.active === false || category.hidden;

  const update = (patch, message) => app.run((tx) => {
    const current = tx.get('services', service.id);
    if (!current) throw new Error('This service no longer exists.');
    return saveService(tx, { ...current, ...patch });
  }, { message });

  return (
    <Box ref={s.setNodeRef} style={s.style}
      sx={{
        p: { xs: 1.25, sm: 1.5 }, border: 1, borderColor: 'divider', borderRadius: '14px', bgcolor: 'background.paper',
        display: { xl: 'grid' }, gridTemplateColumns: { xl: 'minmax(0, 1fr) auto' }, alignItems: 'center', gap: { xl: 2 },
        transition: 'border-color .18s ease', '&:hover': { borderColor: 'primary.light' },
      }}>
      <Stack direction="row" spacing={0.5} alignItems="flex-start">
        <DragHandle attributes={s.attributes} listeners={s.listeners} label={service.name} />
        <Box sx={{ flex: 1, minWidth: 0, opacity: unavailable ? 0.65 : 1, pt: 0.5 }}>
          <Stack direction="row" justifyContent="space-between" spacing={1} alignItems="flex-start">
            <Box sx={{ minWidth: 0 }}>
              <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{service.name}</Typography>
              {service.description && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, overflowWrap: 'anywhere' }}>
                  {service.description}
                </Typography>
              )}
            </Box>
            <Typography sx={{ fontFamily: '"Playfair Display", serif', fontSize: 18, fontWeight: 600, color: 'primary.main', textAlign: 'right', flexShrink: 0 }}>
              {priceLabel(app, service.price, service.startingFrom)}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
            <Chip size="small" label={formatDuration(service.duration)} />
            {service.hidden && <Chip size="small" variant="outlined" label="Hidden" />}
            {service.active === false && <Chip size="small" variant="outlined" label="Inactive" />}
          </Stack>
        </Box>
      </Stack>
      <Stack direction="row" alignItems="center" justifyContent="space-between" useFlexGap flexWrap="wrap"
        sx={{ mt: { xs: 0.5, xl: 0 }, pl: { sm: 5.5, xl: 0 } }}>
        <FormControlLabel
          sx={{ ml: 0, mr: 1 }}
          control={
            <Switch
              checked={service.active !== false}
              onChange={(e) => update({ active: e.target.checked }, e.target.checked ? 'Service activated' : 'Service deactivated')}
              slotProps={{ input: { 'aria-label': `${service.name} active` } }}
            />
          }
          label={<Typography variant="body2">Active</Typography>}
        />
        <Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap">
          <Action title={`Move ${service.name} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUpward fontSize="small" /></Action>
          <Action title={`Move ${service.name} down`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDownward fontSize="small" /></Action>
          <Action title={`Price history for ${service.name}`} onClick={onHistory}><HistoryIcon fontSize="small" /></Action>
          <Action title={service.hidden ? `Show ${service.name}` : `Hide ${service.name}`}
            onClick={() => update({ hidden: !service.hidden }, service.hidden ? 'Service is now visible' : 'Service hidden')}>
            {service.hidden ? <VisibilityOutlined fontSize="small" /> : <VisibilityOffOutlined fontSize="small" />}
          </Action>
          <Action title={`Edit ${service.name}`} onClick={() => app.open('serviceForm', { id: service.id })}><EditOutlined fontSize="small" /></Action>
          <Action title={`Delete ${service.name}`} color="error" onClick={onDelete}><DeleteOutlined fontSize="small" /></Action>
        </Stack>
      </Stack>
    </Box>
  );
}

function CategoryCard({
  category, services, index, count, collapsed, onCollapse, onMove, onMoveService,
  onHistory, onBulk, onDelete, onDeleteService,
}) {
  const app = useApp();
  const s = useSortableStyle(`category:${category.id}`, { type: 'category', id: category.id });
  const [anchor, setAnchor] = useState(null);
  const total = app.data.services.filter((x) => x.categoryId === category.id).length;

  const toggleHidden = () => {
    setAnchor(null);
    app.run((tx) => {
      const current = tx.get('categories', category.id);
      if (!current) throw new Error('This category no longer exists.');
      tx.update('categories', category.id, { hidden: !current.hidden });
    }, { message: category.hidden ? 'Category is now visible' : 'Category hidden' });
  };

  return (
    <Card ref={s.setNodeRef} style={s.style} sx={{ minWidth: 0 }}>
      <Box sx={{ p: { xs: 1.25, sm: 2 }, bgcolor: 'soft.main' }}>
        <Stack direction="row" alignItems="center" spacing={0.5}>
          <DragHandle attributes={s.attributes} listeners={s.listeners} label={category.name} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <Typography variant="h6" component="h2" sx={{ fontSize: { xs: 19, sm: 22 }, overflowWrap: 'anywhere' }}>
                {category.name}
              </Typography>
              {category.hidden && <Chip size="small" label="Hidden" />}
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {total} service{total === 1 ? '' : 's'} · {CATEGORY_KINDS.find((k) => k.value === category.kind)?.label || 'Other'}
            </Typography>
          </Box>
          <Action title={collapsed ? `Expand ${category.name}` : `Collapse ${category.name}`} onClick={onCollapse}>
            {collapsed ? <ExpandMore /> : <ExpandLess />}
          </Action>
        </Stack>
        <Stack direction="row" alignItems="center" justifyContent="space-between" useFlexGap flexWrap="wrap" sx={{ mt: 0.5, pl: { sm: 5.5 } }}>
          <Button startIcon={<AddIcon />} onClick={() => app.open('serviceForm', { categoryId: category.id })}>Add service</Button>
          <Stack direction="row" alignItems="center">
            <Action title={`Move ${category.name} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUpward fontSize="small" /></Action>
            <Action title={`Move ${category.name} down`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDownward fontSize="small" /></Action>
            <Action title={`Edit ${category.name}`} onClick={() => app.open('categoryForm', { id: category.id })}><EditOutlined fontSize="small" /></Action>
            <Action title={`More actions for ${category.name}`} onClick={(e) => setAnchor(e.currentTarget)}><MoreVert /></Action>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
              <MenuItem sx={{ minHeight: 44 }} onClick={toggleHidden}>
                {category.hidden ? 'Show category' : 'Hide category'}
              </MenuItem>
              <MenuItem sx={{ minHeight: 44 }} onClick={() => { setAnchor(null); onBulk(); }}>Edit category prices</MenuItem>
              <MenuItem sx={{ minHeight: 44, color: 'error.main' }} onClick={() => { setAnchor(null); onDelete(); }}>Delete category</MenuItem>
            </Menu>
          </Stack>
        </Stack>
      </Box>
      {!collapsed && (
        <Box sx={{ p: { xs: 1.25, sm: 2 } }}>
          <SortableContext items={services.map((x) => `service:${x.id}`)} strategy={verticalListSortingStrategy}>
            <Stack spacing={1.25}>
              {services.map((service, i) => (
                <ServiceRow
                  key={service.id}
                  service={service}
                  category={category}
                  index={i}
                  count={services.length}
                  onMove={(direction) => onMoveService(service.id, services[i + direction]?.id)}
                  onHistory={() => onHistory(service.id)}
                  onDelete={() => onDeleteService(service)}
                />
              ))}
              {!services.length && (
                <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                  {total ? 'No services in this category match the current filters.' : 'No services in this category yet.'}
                </Typography>
              )}
            </Stack>
          </SortableContext>
        </Box>
      )}
    </Card>
  );
}

export default function Services() {
  const app = useApp();
  const { data } = app;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [showHidden, setShowHidden] = useState(true);
  const [collapsed, setCollapsed] = useState({});
  const [historyId, setHistoryId] = useState(null);
  const [bulk, setBulk] = useState(null);
  const { removeService, removeCategory } = useDelete();

  const sensors = useSensors(
    useSensor(MouseAndPenSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const categories = useMemo(() => sorted(data.categories), [data.categories]);
  const query = search.trim().toLowerCase();

  const groups = categories
    .filter((c) => (filter === 'all' || c.id === filter) && (showHidden || !c.hidden))
    .map((category) => {
      const categoryMatch = query && category.name.toLowerCase().includes(query);
      const services = sorted(data.services.filter((s) => s.categoryId === category.id)).filter((s) =>
        (showHidden || !s.hidden) &&
        (!query || categoryMatch || `${s.name} ${s.description || ''}`.toLowerCase().includes(query)));
      return { category, services };
    })
    .filter((g) => !query || g.services.length || g.category.name.toLowerCase().includes(query));

  const reorder = (type, activeId, overId) => {
    if (!activeId || !overId || activeId === overId) return;
    return app.run((tx) => {
      const table = type === 'category' ? 'categories' : 'services';
      const active = tx.get(table, activeId);
      const over = tx.get(table, overId);
      if (!active || !over) throw new Error('This item no longer exists. Please try again.');
      if (type === 'service' && active.categoryId !== over.categoryId) {
        throw new Error('To move a service to another category, edit the service.');
      }
      const list = sorted(type === 'category'
        ? tx.all('categories')
        : tx.find('services', (s) => s.categoryId === active.categoryId));
      const from = list.findIndex((x) => x.id === activeId);
      const to = list.findIndex((x) => x.id === overId);
      arrayMove(list, from, to).forEach((item, order) => {
        if (item.order === order) return;
        if (type === 'category') tx.update('categories', item.id, { order });
        else saveService(tx, { ...item, order });
      });
    }, { message: '' });
  };

  const collisionDetection = (args) => {
    const active = args.active.data.current;
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((container) => {
        const item = container.data.current;
        return active && item && item.type === active.type &&
          (active.type === 'category' || item.categoryId === active.categoryId);
      }),
    });
  };

  const onDragEnd = ({ active, over }) => {
    if (!over) return;
    const a = active.data.current;
    const b = over.data.current;
    if (a && b && a.type === b.type) reorder(a.type, a.id, b.id);
  };

  const activeCount = data.services.filter((s) => s.active !== false && !s.hidden &&
    !data.categories.find((c) => c.id === s.categoryId)?.hidden).length;

  return (
    <Box>
      <PageHeader
        title="Service menu"
        subtitle={`${categories.length} categories · ${activeCount} services available for booking`}
        actions={
          <>
            <Button variant="outlined" startIcon={<PriceChangeOutlined />} onClick={() => setBulk(filter)} disabled={!data.services.length}>
              Edit prices
            </Button>
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => app.open('categoryForm')}>Add category</Button>
            <Button variant="contained" startIcon={<AddIcon />}
              onClick={() => categories.length
                ? app.open('serviceForm', filter !== 'all' ? { categoryId: filter } : {})
                : app.open('categoryForm')}>
              Add service
            </Button>
          </>
        }
      />

      <Card sx={{ p: 2, mb: 2.5 }}>
        <Grid columns={3} sx={{ alignItems: 'center' }}>
          <SearchField value={search} onChange={setSearch} placeholder="Search services…" />
          <TextField select label="Category" value={categories.some((c) => c.id === filter) ? filter : 'all'}
            onChange={(e) => setFilter(e.target.value)}>
            <MenuItem value="all">All categories</MenuItem>
            {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </TextField>
          <FormControlLabel control={<Switch checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />} label="Show hidden items" />
        </Grid>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
          Drag the handles or use the arrows to change the order. On a touch screen, press and hold a handle to drag.
        </Typography>
      </Card>

      {!categories.length ? (
        <Card>
          <Empty title="Create your service menu" description="Add a category, then add the services you offer."
            action={<Button variant="contained" onClick={() => app.open('categoryForm')}>Add category</Button>} />
        </Card>
      ) : !groups.length ? (
        <Card><Empty title="No matching services" description="Try a different search or show hidden items." /></Card>
      ) : (
        <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragEnd={onDragEnd}>
          <SortableContext items={groups.map((g) => `category:${g.category.id}`)} strategy={verticalListSortingStrategy}>
            <Stack spacing={2.5}>
              {groups.map(({ category, services }, i) => (
                <CategoryCard
                  key={category.id}
                  category={category}
                  services={services}
                  index={i}
                  count={groups.length}
                  collapsed={Boolean(collapsed[category.id]) && !query}
                  onCollapse={() => setCollapsed((prev) => ({ ...prev, [category.id]: !prev[category.id] }))}
                  onMove={(direction) => reorder('category', category.id, groups[i + direction]?.category.id)}
                  onMoveService={(activeId, overId) => reorder('service', activeId, overId)}
                  onHistory={setHistoryId}
                  onBulk={() => setBulk(category.id)}
                  onDelete={() => removeCategory(category)}
                  onDeleteService={removeService}
                />
              ))}
            </Stack>
          </SortableContext>
        </DndContext>
      )}

      {historyId && <PriceHistory serviceId={historyId} onClose={() => setHistoryId(null)} />}
      {bulk && (
        <BulkPriceDialog
          initialCategory={bulk === 'all' || categories.some((c) => c.id === bulk) ? bulk : 'all'}
          onClose={() => setBulk(null)}
        />
      )}
    </Box>
  );
}
