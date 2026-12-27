import React, { useEffect, useState } from 'react';
import {
  Box, Button, Dialog, DialogContent, DialogTitle, IconButton, LinearProgress,
  MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useApp } from '../../context.jsx';
import { Empty, Fields, FormDialog, Grid, validateFields } from '../common.jsx';
import {
  addMonths, endOfMonth, startOfMonth, today, toDate, ymd,
} from '../../lib/utils.js';

export const twoCols = { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' };

export const pageSx = {
  '& .MuiButton-root': { minHeight: 44 },
  '& .MuiIconButton-root': { minWidth: 44, minHeight: 44 },
  '& .MuiChip-clickable': { minHeight: 38 },
  minWidth: 0,
};

export function isValidDate(value) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = toDate(value);
  return !Number.isNaN(d.getTime()) && ymd(d) === value;
}

export function dateError(value) {
  return isValidDate(value) ? '' : 'Enter a valid date.';
}

export function positiveAmount(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 'Enter an amount greater than zero.';
  if (Math.round(n * 100) <= 0) return 'Enter an amount of at least 0.01.';
  return '';
}

export const dayOf = (value) => String(value || '').slice(0, 10);

export function inRange(value, start, end) {
  const d = dayOf(value);
  return Boolean(d) && (!start || d >= start) && (!end || d <= end);
}

export function usePeriod(initialMode = 'monthly', allowAll = false) {
  const { params } = useApp();
  const [mode, setMode] = useState(() => {
    const m = params?.period;
    if (['monthly', 'yearly', 'custom'].includes(m) || (allowAll && m === 'all')) return m;
    return initialMode;
  });
  const [month, setMonth] = useState(() => (
    /^\d{4}-\d{2}$/.test(params?.month || '') ? params.month : today().slice(0, 7)
  ));
  const [year, setYear] = useState(() => (
    /^\d{4}$/.test(params?.year || '') ? params.year : today().slice(0, 4)
  ));
  const [customStart, setCustomStart] = useState(() => params?.start || startOfMonth());
  const [customEnd, setCustomEnd] = useState(() => params?.end || today());

  let start = '';
  let end = '';
  let error = '';
  let label = '';
  if (mode === 'monthly') {
    if (/^\d{4}-\d{2}$/.test(month) && isValidDate(`${month}-01`)) {
      start = `${month}-01`;
      end = endOfMonth(start);
      label = toDate(start).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } else error = 'Choose a valid month.';
  } else if (mode === 'yearly') {
    if (/^\d{4}$/.test(String(year)) && Number(year) >= 1900 && Number(year) <= 2200) {
      start = `${year}-01-01`;
      end = `${year}-12-31`;
      label = String(year);
    } else error = 'Enter a year between 1900 and 2200.';
  } else if (mode === 'custom') {
    start = customStart;
    end = customEnd;
    if (!isValidDate(start) || !isValidDate(end)) error = 'Choose a valid start and end date.';
    else if (start > end) error = 'The start date must be on or before the end date.';
    label = `${start} to ${end}`;
  } else {
    label = 'All time';
  }

  const shift = (delta) => {
    if (mode === 'monthly' && !error) setMonth(addMonths(start, delta).slice(0, 7));
    if (mode === 'yearly' && !error) setYear(String(Number(year) + delta));
  };

  return {
    mode, setMode, month, setMonth, year, setYear,
    customStart, setCustomStart, customEnd, setCustomEnd,
    start, end, error, label, shift,
    comparisonYear: end && isValidDate(end) ? Number(end.slice(0, 4)) : Number(today().slice(0, 4)),
  };
}

export function PeriodFilter({ period, allowAll = false }) {
  const { data } = useApp();
  const currentYear = Number(today().slice(0, 4));
  const years = new Set([currentYear - 1, currentYear, currentYear + 1]);
  [...data.payments, ...data.expenses, ...data.service_records].forEach((x) => {
    const y = Number(dayOf(x.date).slice(0, 4));
    if (y >= 1900 && y <= 2200) years.add(y);
  });
  if (/^\d{4}$/.test(String(period.year))) years.add(Number(period.year));

  const modes = [
    ['monthly', 'Monthly'],
    ['yearly', 'Yearly'],
    ['custom', 'Custom range'],
    ...(allowAll ? [['all', 'All time']] : []),
  ];

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label="Report period"
        sx={{ display: { xs: 'grid', sm: 'flex' }, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))' } }}>
        {modes.map(([value, label]) => (
          <Button
            key={value}
            variant={period.mode === value ? 'contained' : 'outlined'}
            aria-pressed={period.mode === value}
            onClick={() => period.setMode(value)}
            sx={{
              flex: { xs: '1 1 auto', sm: '0 0 auto' },
              px: { xs: 1, sm: 2 },
              gridColumn: { xs: modes.length === 3 && value === 'custom' ? '1 / -1' : 'auto', sm: 'auto' },
            }}
          >
            {label}
          </Button>
        ))}
      </Stack>
      {(period.mode === 'monthly' || period.mode === 'yearly') && (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ maxWidth: 480 }}>
          <Button variant="outlined" onClick={() => period.shift(-1)} aria-label="Previous period" sx={{ minWidth: 48, px: 1 }}>
            ‹
          </Button>
          {period.mode === 'monthly' ? (
            <TextField
              type="month"
              label="Month"
              value={period.month}
              onChange={(e) => period.setMonth(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              error={Boolean(period.error)}
            />
          ) : (
            <TextField select label="Year" value={period.year} onChange={(e) => period.setYear(e.target.value)}>
              {[...years].sort((a, b) => b - a).map((y) => <MenuItem key={y} value={String(y)}>{y}</MenuItem>)}
            </TextField>
          )}
          <Button variant="outlined" onClick={() => period.shift(1)} aria-label="Next period" sx={{ minWidth: 48, px: 1 }}>
            ›
          </Button>
        </Stack>
      )}
      {period.mode === 'custom' && (
        <Grid columns={2} sx={{ maxWidth: 560 }}>
          <TextField
            type="date" label="From" value={period.customStart}
            onChange={(e) => period.setCustomStart(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            error={Boolean(period.error)}
          />
          <TextField
            type="date" label="To" value={period.customEnd}
            onChange={(e) => period.setCustomEnd(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            error={Boolean(period.error)}
          />
        </Grid>
      )}
      {period.error && <Typography color="error" variant="body2" role="alert">{period.error}</Typography>}
    </Stack>
  );
}

export function ProfitBanner({ income, expenses }) {
  const { money } = useApp();
  const profit = Math.round((income - expenses) * 100) / 100;
  const color = profit < 0 ? 'error' : 'success';
  return (
    <Box
      sx={{
        p: { xs: 2, sm: 2.5 }, borderRadius: '20px', border: 1,
        borderColor: `${color}.main`, bgcolor: 'background.paper',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        gap: 1.5, flexWrap: 'wrap',
      }}
    >
      <Box>
        <Typography color={`${color}.main`} fontWeight={600}>
          {profit < 0 ? 'Net loss' : profit > 0 ? 'Net profit' : 'Break-even'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {income > 0 ? `${Math.round((profit / income) * 1000) / 10}% of total income` : 'Total income minus total expenses'}
        </Typography>
      </Box>
      <Typography sx={{
        fontFamily: '"Playfair Display", serif', fontWeight: 600,
        fontSize: { xs: 30, sm: 38 }, color: `${color}.main`, overflowWrap: 'anywhere',
      }}>
        {money(profit)}
      </Typography>
    </Box>
  );
}

export function Breakdown({ items, empty = 'No data for this period.', limit, onClick }) {
  const { money } = useApp();
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return <Empty title={empty} />;
  const max = Math.max(...items.map((x) => Math.abs(x.amount || 0)), 0);
  const visible = limit && !expanded ? items.slice(0, limit) : items;
  return (
    <Stack spacing={1.75}>
      {visible.map((item, i) => (
        <Box
          key={item.key || `${item.name}-${i}`}
          onClick={onClick ? () => onClick(item) : undefined}
          sx={{ cursor: onClick ? 'pointer' : 'default' }}
        >
          <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ mb: 0.6 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{item.name}</Typography>
              {item.detail && <Typography variant="caption" color="text.secondary">{item.detail}</Typography>}
            </Box>
            <Typography variant="body2" fontWeight={600} sx={{ flexShrink: 0 }}>
              {item.display ?? money(item.amount)}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={max > 0 ? Math.max(0, Math.min(100, (Math.abs(item.amount || 0) / max) * 100)) : 0}
            aria-label={item.name}
            sx={{ height: 6, borderRadius: 6, bgcolor: 'soft.main', '& .MuiLinearProgress-bar': { bgcolor: item.color || 'primary.main', borderRadius: 6 } }}
          />
        </Box>
      ))}
      {limit && items.length > limit && (
        <Button onClick={() => setExpanded((v) => !v)}>{expanded ? 'Show fewer' : `Show all ${items.length}`}</Button>
      )}
    </Stack>
  );
}

export function useChartColors() {
  // These muted colors remain distinguishable on both light and dark surfaces.
  return ['#B77D68', '#B49A62', '#6F9B83', '#7193AB', '#A17D9E', '#C58C55', '#7E8F6A', '#C17F8D', '#8C817B', '#5F9E9B'];
}

export function ImageDialog({ src, title = 'Photo', onClose }) {
  return (
    <Dialog open={Boolean(src)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {title}
        <IconButton aria-label="Close" onClick={onClose}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>
        {src && <Box component="img" src={src} alt={title} sx={{ width: '100%', maxHeight: '75vh', objectFit: 'contain' }} />}
      </DialogContent>
    </Dialog>
  );
}

export function LoadMore({ shown, total, onClick }) {
  if (shown >= total) return null;
  return (
    <Box sx={{ textAlign: 'center', mt: 2 }}>
      <Button variant="outlined" onClick={onClick}>Show more ({total - shown} remaining)</Button>
    </Box>
  );
}

export function useLimit(resetKey, size = 24) {
  const [limit, setLimit] = useState(size);
  useEffect(() => setLimit(size), [resetKey, size]);
  return [limit, () => setLimit((n) => n + size)];
}

export function Missing({ title = 'Item unavailable', onClose }) {
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogContent>
        <Empty title={title} description="This item may have been deleted." action={<Button variant="contained" onClick={onClose}>Close</Button>} />
      </DialogContent>
    </Dialog>
  );
}

/** Local form wrapper that displays validation errors on the corresponding fields. */
export function EntityForm({ title, initial, fields, onSave, onClose, onDelete, children, maxWidth = 'sm', submitLabel = 'Save' }) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const resolved = typeof fields === 'function' ? fields(values) : fields;
  return (
    <FormDialog
      title={title}
      onClose={onClose}
      maxWidth={maxWidth}
      submitLabel={submitLabel}
      deleteAction={onDelete && <Button color="error" onClick={onDelete}>Delete</Button>}
      onSubmit={async () => {
        const nextErrors = validateFields(resolved, values);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length) throw new Error('Please correct the highlighted fields.');
        await onSave(values);
      }}
    >
      <Fields
        fields={resolved}
        values={values}
        onChange={(updater) => {
          setValues(updater);
          setErrors({});
        }}
        errors={errors}
      />
      {typeof children === 'function' ? children(values, setValues) : children}
    </FormDialog>
  );
}

