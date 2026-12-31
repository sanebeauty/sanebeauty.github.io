import React, { useState } from 'react';
import {
  Avatar, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, IconButton, MenuItem, Stack, TextField, Typography, Switch,
  FormControlLabel, Alert, Autocomplete, InputAdornment, useMediaQuery, Tooltip,
} from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import AddAPhotoOutlined from '@mui/icons-material/AddAPhotoOutlined';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import PhoneOutlined from '@mui/icons-material/PhoneOutlined';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import EmailOutlined from '@mui/icons-material/EmailOutlined';
import SpaOutlined from '@mui/icons-material/SpaOutlined';
import { useApp } from '../context.jsx';
import { initials, readImage, contactLinks, validEmail } from '../lib/utils.js';

export function Logo({ size = 'medium', subtitle = false }) {
  const large = size === 'large';
  return (
    <Stack direction="row" spacing={1.2} alignItems="center">
      <Box sx={{
        width: large ? 58 : 38, height: large ? 58 : 38, borderRadius: '50%',
        display: 'grid', placeItems: 'center', flexShrink: 0,
        background: 'linear-gradient(135deg, #EBCFC2 0%, #C99D83 55%, #B68A62 100%)',
        color: '#FFF9F3', boxShadow: 'inset 0 0 0 3px rgba(255,255,255,.25)',
      }}>
        <Typography component="span" sx={{ fontFamily: '"Playfair Display", serif', fontStyle: 'italic', fontSize: large ? 34 : 23, lineHeight: 1 }}>
          S
        </Typography>
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="div" sx={{
          fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600,
          fontSize: large ? { xs: 32, sm: 38 } : { xs: 22, sm: 25 },
          lineHeight: 1.05, letterSpacing: '-0.02em', whiteSpace: 'nowrap',
        }}>
          Sané Beauty
        </Typography>
        {subtitle && (
          <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: '0.18em', textTransform: 'uppercase', fontSize: 10 }}>
            Your beauty, your sanctuary
          </Typography>
        )}
      </Box>
    </Stack>
  );
}

export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      justifyContent="space-between"
      alignItems={{ xs: 'stretch', sm: 'center' }}
      spacing={1.5}
      sx={{ mb: { xs: 2.5, md: 3.5 } }}
    >
      <Box sx={{ minWidth: 0 }}>
        {back}
        <Typography variant="h4" component="h1" sx={{ fontSize: { xs: 28, sm: 32, md: 36 }, lineHeight: 1.2 }}>{title}</Typography>
        {subtitle && <Typography color="text.secondary" sx={{ mt: 0.75, fontSize: { xs: 13.5, sm: 14 } }}>{subtitle}</Typography>}
      </Box>
      {actions && <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" sx={{ '& > *': { flex: { xs: '1 1 auto', sm: '0 0 auto' } } }}>{actions}</Stack>}
    </Stack>
  );
}

export function Section({ title, subtitle, action, children, sx = {}, contentSx = {} }) {
  return (
    <Card sx={{ minWidth: 0, ...sx }}>
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } }, ...contentSx }}>
        {(title || action) && (
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 2 }}>
            <Box sx={{ minWidth: 0 }}>
              {title && <Typography variant="h6" component="h2" sx={{ fontSize: 20 }}>{title}</Typography>}
              {subtitle && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3 }}>{subtitle}</Typography>}
            </Box>
            {action}
          </Stack>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

export function StatCard({ label, value, icon, color = 'primary.main', hint, onClick }) {
  return (
    <Card
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); }
      } : undefined}
      sx={{
        height: '100%', cursor: onClick ? 'pointer' : 'default',
        transition: 'transform .2s ease, border-color .2s ease, box-shadow .2s ease',
        '&:hover': onClick ? { transform: 'translateY(-2px)', borderColor: 'primary.light' } : {},
        '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: 2 },
      }}
    >
      <CardContent sx={{ p: { xs: 1.75, sm: 2.5 }, '&:last-child': { pb: { xs: 1.75, sm: 2.5 } } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Typography variant="body2" color="text.secondary" fontWeight={500}>{label}</Typography>
          {icon && (
            <Box sx={{
              width: { xs: 30, sm: 40 }, height: { xs: 30, sm: 40 }, flexShrink: 0,
              borderRadius: '12px', display: 'grid',
              placeItems: 'center', bgcolor: 'soft.main', color,
              '& .MuiSvgIcon-root': { fontSize: { xs: 17, sm: 20 } },
            }}>{icon}</Box>
          )}
        </Stack>
        <Typography sx={{
          fontFamily: '"Playfair Display", serif', fontSize: { xs: 23, sm: 28 },
          fontWeight: 600, mt: 1, color: color === 'primary.main' ? 'text.primary' : color,
          overflowWrap: 'anywhere',
        }}>
          {value}
        </Typography>
        {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
      </CardContent>
    </Card>
  );
}

export function Empty({ title = 'Nothing here yet', description, action, icon }) {
  return (
    <Stack alignItems="center" justifyContent="center" spacing={1} sx={{ py: 4, px: 2, textAlign: 'center' }}>
      <Box sx={{ width: 48, height: 48, borderRadius: '50%', bgcolor: 'soft.main', color: 'primary.main', display: 'grid', placeItems: 'center' }}>
        {icon || <SpaOutlined />}
      </Box>
      <Typography fontWeight={600}>{title}</Typography>
      {description && <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>{description}</Typography>}
      {action && <Box sx={{ pt: 1 }}>{action}</Box>}
    </Stack>
  );
}

export function Grid({ children, columns = 2, min, gap = 2, sx = {} }) {
  let template;
  if (typeof columns === 'string' || (columns && typeof columns === 'object')) template = columns;
  else if (min) template = `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`;
  else template = { xs: 'minmax(0, 1fr)', sm: `repeat(${columns}, minmax(0, 1fr))` };
  return <Box sx={{ display: 'grid', gridTemplateColumns: template, gap, ...sx }}>{children}</Box>;
}

export function SearchField({ value, onChange, placeholder = 'Search…', sx = {} }) {
  return (
    <TextField
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      sx={sx}
      slotProps={{
        input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
        htmlInput: { 'aria-label': placeholder },
      }}
    />
  );
}

export function ClientAvatar({ client, size = 42 }) {
  return (
    <Avatar
      src={client?.photo || undefined}
      alt={client?.name || ''}
      sx={{
        width: size, height: size, bgcolor: 'soft.main', color: 'primary.main',
        fontFamily: '"Playfair Display", serif', fontWeight: 600, fontSize: size * 0.38,
        flexShrink: 0,
      }}
    >
      {initials(client?.name)}
    </Avatar>
  );
}

const statusColors = {
  Booked: 'info', Confirmed: 'success', Completed: 'primary',
  Cancelled: 'default', 'No-Show': 'error', Pass: 'success', Fail: 'error',
  Unpaid: 'warning', 'Partially Paid': 'info', Paid: 'success', Overdue: 'error',
};
export function StatusChip({ status, size = 'small' }) {
  const theme = useTheme();
  const color = statusColors[status] || 'default';
  const main = color === 'default' ? theme.palette.text.secondary : theme.palette[color].main;
  return (
    <Chip
      label={status}
      size={size}
      sx={{
        color: main,
        bgcolor: alpha(main, theme.palette.mode === 'dark' ? 0.16 : 0.1),
        border: '1px solid',
        borderColor: alpha(main, 0.16),
        fontWeight: 600,
      }}
    />
  );
}

export function ImageUpload({ value, onChange, label = 'Upload photo', multiple = false }) {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const inputRef = React.useRef(null);

  const handle = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      for (const file of files) {
        const image = await readImage(file);
        onChange(image);
      }
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack direction="row" spacing={1.5} alignItems="center" useFlexGap flexWrap="wrap">
      {!multiple && value && (
        <Box component="img" src={value} alt={label} sx={{ width: 64, height: 64, objectFit: 'cover', borderRadius: '12px', border: 1, borderColor: 'divider' }} />
      )}
      <input ref={inputRef} type="file" accept="image/*" hidden multiple={multiple} onChange={handle} />
      <Button variant="outlined" startIcon={<AddAPhotoOutlined />} disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? 'Uploading…' : label}
      </Button>
      {!multiple && value && <Button color="inherit" onClick={() => onChange('')}>Remove</Button>}
    </Stack>
  );
}

/**
 * Declarative form fields.
 * field: { name, label, type, options, required, min, max, step, full, helper, disabled, ... }
 * types: text, email, tel, number, date, time, multiline, select, multiselect,
 *        switch, image, tags, password
 * options: strings or { value, label }
 */
export function Fields({ fields, values, onChange, errors = {}, columns = 2 }) {
  const set = (name, value) => onChange((prev) => ({ ...prev, [name]: value }));
  return (
    <Grid columns={columns}>
      {fields.filter(Boolean).filter((f) => !f.hidden && (!f.show || f.show(values))).map((f) => {
        const value = values[f.name];
        const error = errors[f.name];
        const wrapper = { gridColumn: f.full || ['multiline', 'image', 'tags'].includes(f.type) ? '1 / -1' : 'auto', minWidth: 0 };
        if (f.type === 'custom') return <Box key={f.name} sx={wrapper}>{f.render(values, set)}</Box>;
        if (f.type === 'heading') {
          return (
            <Typography key={f.name || f.label} variant="h6" sx={{ gridColumn: '1 / -1', fontSize: 18, mt: 1 }}>
              {f.label}
            </Typography>
          );
        }
        if (f.type === 'switch') {
          return (
            <Box key={f.name} sx={{ ...wrapper, display: 'flex', alignItems: 'center' }}>
              <FormControlLabel
                control={<Switch checked={Boolean(value)} onChange={(e) => set(f.name, e.target.checked)} disabled={f.disabled} />}
                label={f.label}
              />
            </Box>
          );
        }
        if (f.type === 'image') {
          return (
            <Box key={f.name} sx={wrapper}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{f.label}</Typography>
              <ImageUpload value={value} onChange={(v) => set(f.name, v)} label={value ? 'Change photo' : `Upload ${String(f.label || 'photo').toLowerCase()}`} />
            </Box>
          );
        }
        if (f.type === 'tags') {
          return (
            <Box key={f.name} sx={wrapper}>
              <Autocomplete
                multiple freeSolo
                options={f.options || []}
                value={Array.isArray(value) ? value : []}
                onChange={(_, v) => set(f.name, [...new Set(v.map((x) => String(x).trim()).filter(Boolean))])}
                renderInput={(params) => (
                  <TextField {...params} label={f.label} error={Boolean(error)} helperText={error || f.helper || 'Choose a tag or type your own and press Enter.'} />
                )}
              />
            </Box>
          );
        }

        const options = (f.options || []).map((o) => typeof o === 'object' ? o : { value: o, label: o });
        const select = f.type === 'select' || f.type === 'multiselect';
        let current = value ?? (f.type === 'multiselect' ? [] : '');
        // Preserve historical values that are no longer in the available options.
        if (f.type === 'select' && current !== '' && !options.some((o) => String(o.value) === String(current))) {
          options.push({ value: current, label: String(current) });
        }
        if (f.type === 'select' && current !== '') {
          const match = options.find((o) => String(o.value) === String(current));
          if (match) current = match.value;
        }

        return (
          <Box key={f.name} sx={wrapper}>
            <TextField
              label={f.label}
              name={f.name}
              type={select ? undefined : f.type === 'multiline' ? 'text' : f.type || 'text'}
              select={select}
              multiline={f.type === 'multiline'}
              minRows={f.type === 'multiline' ? (f.rows || 2) : undefined}
              value={current}
              onChange={(e) => set(f.name, e.target.value)}
              required={f.required}
              disabled={f.disabled}
              error={Boolean(error)}
              helperText={error || f.helper || ''}
              placeholder={f.placeholder}
              autoFocus={f.autoFocus}
              slotProps={{
                inputLabel: ['date', 'time'].includes(f.type) ? { shrink: true } : undefined,
                htmlInput: {
                  min: f.min, max: f.max,
                  step: f.step ?? (f.type === 'number' ? 'any' : undefined),
                  list: f.list,
                },
                select: select ? {
                  multiple: f.type === 'multiselect',
                  renderValue: f.type === 'multiselect'
                    ? (selected) => selected.map((v) => options.find((o) => o.value === v)?.label || v).join(', ')
                    : undefined,
                } : undefined,
              }}
            >
              {select && f.type === 'select' && !f.required && <MenuItem value=""><em>{f.emptyLabel || 'None'}</em></MenuItem>}
              {select && options.map((o) => <MenuItem key={String(o.value)} value={o.value}>{o.label}</MenuItem>)}
            </TextField>
          </Box>
        );
      })}
    </Grid>
  );
}

export function validateFields(fields, values) {
  const errors = {};
  for (const f of fields.filter(Boolean)) {
    if (f.hidden || (f.show && !f.show(values)) || ['heading', 'custom', 'switch'].includes(f.type)) continue;
    const v = values[f.name];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    if (f.required && (empty || (typeof v === 'string' && !v.trim()))) {
      errors[f.name] = `${f.label} is required.`;
      continue;
    }
    if (empty) continue;
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) errors[f.name] = 'Enter a valid number.';
      else if (f.min !== undefined && n < f.min) errors[f.name] = `${f.label} must be at least ${f.min}.`;
      else if (f.max !== undefined && n > f.max) errors[f.name] = `${f.label} must be at most ${f.max}.`;
    }
    if (f.type === 'email' && !validEmail(v)) errors[f.name] = 'Enter a valid email address.';
    if (f.type === 'tel' && String(v).replace(/\D/g, '').length < 7) errors[f.name] = 'Enter a valid phone number.';
    if (f.validate) {
      const message = f.validate(v, values);
      if (message) errors[f.name] = message;
    }
  }
  return errors;
}

export function FormDialog({
  title, onClose, onSubmit, children, submitLabel = 'Save', maxWidth = 'sm',
  extraActions, deleteAction, busy: externalBusy = false, hideSubmit = false,
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm')) && (maxWidth === 'md' || maxWidth === 'lg');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy || !onSubmit) return;
    setError('');
    setBusy(true);
    try {
      await onSubmit(e);
    } catch (err) {
      setError(err.message || 'Please check the form and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth={maxWidth} fullScreen={fullScreen} scroll="paper">
      <Box component="form" onSubmit={submit} noValidate sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1, maxHeight: 'inherit' }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, pr: 1.5 }}>
          <Typography component="span" variant="h5" sx={{ fontSize: { xs: 22, sm: 25 } }}>{title}</Typography>
          <IconButton aria-label="Close" onClick={onClose} disabled={busy}><CloseIcon /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ pt: '20px !important' }}>
          {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
          {children}
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1, flexWrap: 'wrap', pb: 'calc(16px + env(safe-area-inset-bottom))' }}>
          {deleteAction}
          <Box sx={{ flex: 1 }} />
          {extraActions}
          <Button onClick={onClose} color="inherit" disabled={busy}>{hideSubmit ? 'Close' : 'Cancel'}</Button>
          {!hideSubmit && <Button type="submit" variant="contained" disabled={busy || externalBusy}>{busy ? 'Saving…' : submitLabel}</Button>}
        </DialogActions>
      </Box>
    </Dialog>
  );
}

/** A complete validated dialog for simple entities. */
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
        const errs = validateFields(resolved, values);
        setErrors(errs);
        if (Object.keys(errs).length) throw new Error('Please correct the highlighted fields.');
        await onSave(values);
      }}
    >
      <Fields fields={resolved} values={values} onChange={setValues} errors={errors} />
      {typeof children === 'function' ? children(values, setValues) : children}
    </FormDialog>
  );
}

export function ContactButtons({ client, message = '', subject, compact = false }) {
  const links = contactLinks(client, message, subject);
  const items = [
    ['Call', links.call, <PhoneOutlined fontSize="small" />],
    ['Text', links.sms, <SmsOutlined fontSize="small" />],
    ['WhatsApp', links.whatsapp, <WhatsApp fontSize="small" />],
    ['Email', links.email, <EmailOutlined fontSize="small" />],
  ];
  return (
    <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
      {items.map(([label, href, icon]) => (
        <Tooltip key={label} title={href ? label : `No ${label === 'Email' ? 'email' : 'phone number'} saved`}>
          <span>
            {compact ? (
              <IconButton
                component={href ? 'a' : 'button'}
                href={href || undefined}
                target={label === 'WhatsApp' && href ? '_blank' : undefined}
                rel="noopener noreferrer"
                disabled={!href}
                aria-label={label}
                size="small"
                onClick={(e) => e.stopPropagation()}
              >{icon}</IconButton>
            ) : (
              <Button
                component={href ? 'a' : 'button'}
                href={href || undefined}
                target={label === 'WhatsApp' && href ? '_blank' : undefined}
                rel="noopener noreferrer"
                disabled={!href}
                variant="outlined"
                size="small"
                startIcon={icon}
                onClick={(e) => e.stopPropagation()}
              >{label}</Button>
            )}
          </span>
        </Tooltip>
      ))}
    </Stack>
  );
}

export function ClientPicker({ value, onChange, error, disabled = false, required = true, label = 'Client' }) {
  const { data, open } = useApp();
  const selected = data.clients.find((c) => c.id === value) || null;
  return (
    <Stack direction="row" spacing={1} alignItems="flex-start">
      <Autocomplete
        sx={{ flex: 1, minWidth: 0 }}
        options={[...data.clients].sort((a, b) => a.name.localeCompare(b.name))}
        value={selected}
        disabled={disabled}
        onChange={(_, c) => onChange(c?.id || '')}
        getOptionLabel={(c) => c.name || ''}
        isOptionEqualToValue={(a, b) => a.id === b.id}
        filterOptions={(options, state) => {
          const q = state.inputValue.toLowerCase().trim();
          if (!q) return options;
          return options.filter((c) => [c.name, c.phone, c.email].some((v) => String(v || '').toLowerCase().includes(q)));
        }}
        renderOption={(props, c) => {
          const { key, ...rest } = props;
          return (
            <Box component="li" key={key} {...rest}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <ClientAvatar client={c} size={32} />
                <Box>
                  <Typography variant="body2" fontWeight={600}>{c.name}</Typography>
                  <Typography variant="caption" color="text.secondary">{c.phone || c.email}</Typography>
                </Box>
              </Stack>
            </Box>
          );
        }}
        renderInput={(params) => <TextField {...params} label={label} required={required} error={Boolean(error)} helperText={error || ''} placeholder="Search name, phone or email" />}
      />
      {!disabled && (
        <Tooltip title="Add new client">
          <Button
            variant="outlined"
            aria-label="Add new client"
            sx={{ minWidth: 44, px: 1, height: 40 }}
            onClick={() => open('clientForm', { onSaved: (client) => onChange(client.id) })}
          >
            <AddIcon />
          </Button>
        </Tooltip>
      )}
    </Stack>
  );
}

export function Detail({ label, children }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
      <Typography component="div" variant="body2" sx={{ mt: 0.25, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {children === '' || children == null ? '—' : children}
      </Typography>
    </Box>
  );
}
