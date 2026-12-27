import React, { useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, Dialog,
  DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography, MenuItem,
} from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import Close from '@mui/icons-material/Close';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import { useApp } from '../../context.jsx';
import { Empty, ImageUpload } from '../common.jsx';
import { uid, today, toDate, ymd } from '../../lib/utils.js';

export const LEVELS = Array.from({ length: 10 }, (_, i) => i + 1);

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const d = toDate(value);
  return !Number.isNaN(d.getTime()) && ymd(d) === value;
}

export const dateValidator = (v) => (validDate(v) ? '' : 'Enter a valid date.');
export const pastDateValidator = (v) => {
  if (!validDate(v)) return 'Enter a valid date.';
  return v > today() ? 'This date cannot be in the future.' : '';
};

export function matchClient(client, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  if ([client.name, client.phone, client.email].some((v) => String(v || '').toLowerCase().includes(q))) return true;
  const digits = q.replace(/\D/g, '');
  return Boolean(digits && /^[\d\s()+.-]+$/.test(q) && String(client.phone || '').replace(/\D/g, '').includes(digits));
}

export function sortClients(data, clients, mode, statsFor) {
  return [...clients].sort((a, b) => {
    const byName = String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
    if (mode === 'name') return byName;
    const av = statsFor(a.id).lastVisit || '';
    const bv = statsFor(b.id).lastVisit || '';
    return bv.localeCompare(av) || byName;
  });
}

export function allTags(data) {
  return [...new Set(data.clients.flatMap((c) => c.tags || []))].sort((a, b) => a.localeCompare(b));
}

export function Fold({ title, subtitle, children, defaultExpanded = false, expanded, onChange, error = false }) {
  const controlled = expanded === undefined ? {} : { expanded, onChange: (_, v) => onChange?.(v) };
  return (
    <Accordion
      disableGutters
      elevation={0}
      defaultExpanded={defaultExpanded}
      {...controlled}
      sx={{
        border: 1, borderColor: error ? 'error.main' : 'divider', borderRadius: '14px !important',
        bgcolor: 'background.paper', '&:before': { display: 'none' }, overflow: 'hidden',
      }}
    >
      <AccordionSummary expandIcon={<ExpandMore />} sx={{ minHeight: 54 }}>
        <Box>
          <Typography fontWeight={600}>{title}</Typography>
          {subtitle && <Typography variant="caption" color="text.secondary">{subtitle}</Typography>}
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 1, pb: 2 }}>{children}</AccordionDetails>
    </Accordion>
  );
}

export const panelSx = {
  p: { xs: 1.5, sm: 2 }, border: 1, borderColor: 'divider', borderRadius: '16px',
  bgcolor: 'background.paper', minWidth: 0,
};

// Draft removals use the shared confirmation dialog; the change is persisted when the form is saved.
export async function removeDraft(app, title, callback) {
  const ok = await app.remove(() => true, {
    title,
    message: 'This item will be removed from the form. The change takes effect when you save.',
    success: 'Removed from form',
  });
  if (ok) callback();
  return ok;
}

export function SafetyWarnings({ clientId, chemical = true, showPassed = false }) {
  const app = useApp();
  const client = app.data.clients.find((c) => c.id === clientId);
  if (!client) return null;
  const tests = app.data.patch_tests
    .filter((p) => p.clientId === clientId)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const failed = tests.filter((p) => String(p.result).toLowerCase() === 'fail');
  return (
    <Stack spacing={1} sx={{ '&:empty': { display: 'none' } }}>
      {client.allergies && <Alert severity="error"><strong>Allergies / sensitivities:</strong> {client.allergies}</Alert>}
      {client.medicalNotes && <Alert severity="warning"><strong>Medical notes:</strong> {client.medicalNotes}</Alert>}
      {failed.map((p) => (
        <Alert key={p.id} severity="error">
          <strong>Failed patch test:</strong> {p.product} on {app.date(p.date)}.{p.notes ? ` ${p.notes}` : ''}
        </Alert>
      ))}
      {!tests.length && (
        <Alert severity={chemical ? 'warning' : 'info'}>
          <strong>No patch test recorded.</strong> Perform a patch test before chemical services.
        </Alert>
      )}
      {showPassed && tests.length > 0 && !failed.length && (
        <Alert severity="success">Latest patch test: {tests[0].result} — {tests[0].product} ({app.date(tests[0].date)}).</Alert>
      )}
    </Stack>
  );
}

export const photoSrc = (p) => p?.src || p?.data || p?.url || p?.image || '';
export const photoType = (p) => (String(p?.type || p?.kind || '').toLowerCase() === 'after' ? 'after' : 'before');

export function PhotoGallery({ photos, onAdd, onDelete, editable = true, compact = false }) {
  const app = useApp();
  const [type, setType] = useState('before');
  const [caption, setCaption] = useState('');
  const [filter, setFilter] = useState('all');
  const [viewing, setViewing] = useState(null);

  const ordered = [...(photos || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const visible = ordered.filter((p) => filter === 'all' || photoType(p) === filter);
  const index = visible.findIndex((p) => p.id === viewing);
  const current = index >= 0 ? visible[index] : null;

  const add = (src) => {
    if (!src) return;
    onAdd?.({ id: uid(), type, src, caption: caption.trim(), date: today(), recordId: '' });
  };

  const del = async (p) => {
    const result = await onDelete?.(p);
    if (result !== false) setViewing((v) => (v === p.id ? null : v));
  };

  return (
    <Stack spacing={2}>
      {editable && onAdd && (
        <Box sx={{ ...panelSx, bgcolor: 'background.default' }}>
          <Stack spacing={1.5}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '110px minmax(0,1fr)', sm: '140px minmax(0,1fr)' }, gap: 1 }}>
              <TextField select label="Photo type" value={type} onChange={(e) => setType(e.target.value)}>
                <MenuItem value="before">Before</MenuItem>
                <MenuItem value="after">After</MenuItem>
              </TextField>
              <TextField label="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} />
            </Box>
            <ImageUpload multiple onChange={add} label={`Add ${type} photos`} />
          </Stack>
        </Box>
      )}
      {!compact && ordered.length > 0 && (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {[['all', 'All'], ['before', 'Before'], ['after', 'After']].map(([value, label]) => (
            <Chip
              key={value}
              label={`${label} (${value === 'all' ? ordered.length : ordered.filter((p) => photoType(p) === value).length})`}
              color={filter === value ? 'primary' : 'default'}
              variant={filter === value ? 'filled' : 'outlined'}
              onClick={() => setFilter(value)}
              sx={{ height: 36 }}
            />
          ))}
        </Stack>
      )}
      {visible.length ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 120px), 1fr))', gap: 1.5 }}>
          {visible.map((p) => (
            <Box key={p.id} sx={{ position: 'relative', minWidth: 0, border: 1, borderColor: 'divider', borderRadius: '14px', overflow: 'hidden' }}>
              <Box
                component="button"
                type="button"
                aria-label={`Enlarge ${photoType(p)} photo`}
                onClick={() => setViewing(p.id)}
                sx={{ display: 'block', width: '100%', p: 0, border: 0, cursor: 'zoom-in', bgcolor: 'soft.main', position: 'relative' }}
              >
                <Box component="img" src={photoSrc(p)} alt={p.caption || `${photoType(p)} photo`} loading="lazy"
                  sx={{ display: 'block', width: '100%', aspectRatio: '1', objectFit: 'cover' }} />
                <Chip size="small" label={photoType(p) === 'after' ? 'After' : 'Before'}
                  sx={{ position: 'absolute', top: 6, left: 6, bgcolor: 'background.paper' }} />
              </Box>
              <Stack direction="row" alignItems="center" sx={{ pl: 1, minHeight: 40 }}>
                <Box sx={{ flex: 1, minWidth: 0, py: 0.5 }}>
                  <Typography variant="caption" component="div" noWrap>{p.caption || app.date(p.date)}</Typography>
                  {p.caption && <Typography variant="caption" component="div" color="text.secondary" noWrap>{app.date(p.date)}</Typography>}
                </Box>
                {editable && onDelete && (
                  <IconButton aria-label="Delete photo" size="small" onClick={() => del(p)}><DeleteOutline fontSize="small" /></IconButton>
                )}
              </Stack>
            </Box>
          ))}
        </Box>
      ) : (
        <Empty title={ordered.length ? 'No photos in this view' : 'No photos yet'} description="Before and after photos will appear here." />
      )}

      <Dialog open={Boolean(current)} onClose={() => setViewing(null)} maxWidth="lg" fullWidth
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' && index > 0) setViewing(visible[index - 1].id);
          if (e.key === 'ArrowRight' && index < visible.length - 1) setViewing(visible[index + 1].id);
        }}>
        {current && (
          <>
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography component="span" variant="h6">{photoType(current) === 'after' ? 'After' : 'Before'} · {app.date(current.date)}</Typography>
              <IconButton aria-label="Close photo" onClick={() => setViewing(null)}><Close /></IconButton>
            </DialogTitle>
            <DialogContent>
              <Box component="img" src={photoSrc(current)} alt={current.caption || 'Enlarged client photo'}
                sx={{ display: 'block', width: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: '12px' }} />
              {current.caption && <Typography sx={{ mt: 1.5, textAlign: 'center' }}>{current.caption}</Typography>}
            </DialogContent>
            <DialogActions sx={{ p: 2, justifyContent: 'space-between' }}>
              <Button startIcon={<ChevronLeft />} disabled={index <= 0} onClick={() => setViewing(visible[index - 1].id)}>Previous</Button>
              <Typography variant="body2" color="text.secondary">{index + 1} / {visible.length}</Typography>
              <Button endIcon={<ChevronRight />} disabled={index >= visible.length - 1} onClick={() => setViewing(visible[index + 1].id)}>Next</Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Stack>
  );
}

export const PATCH_FIELDS = [
  { name: 'date', label: 'Date tested', type: 'date', required: true, validate: pastDateValidator },
  { name: 'product', label: 'Product tested', required: true, placeholder: "e.g., L'Oréal Majirel 6.1" },
  { name: 'result', label: 'Result', type: 'select', required: true, options: ['Pass', 'Fail'] },
  { name: 'notes', label: 'Notes', type: 'multiline' },
];

export const CONSENT_FIELDS = [
  { name: 'date', label: 'Consent date', type: 'date', required: true, validate: pastDateValidator },
  { name: 'type', label: 'Consent / waiver type', required: true, placeholder: 'e.g., Chemical services' },
  { name: 'note', label: 'Consent / waiver notes', type: 'multiline', required: true },
  { name: 'signature', label: 'Client signature (typed name)', full: true },
];
