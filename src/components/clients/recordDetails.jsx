import React from 'react';
import {
  Autocomplete, Box, Button, Chip, IconButton, MenuItem, Stack, TextField, Typography, Alert,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import { useApp } from '../../context.jsx';
import { Fields, Grid } from '../common.jsx';
import { CHEMICAL_TYPES, CATEGORY_KINDS } from '../../lib/constants.js';
import { productName, usageInUnits, isExpired } from '../../lib/domain.js';
import { uid, num, round } from '../../lib/utils.js';
import { LEVELS, panelSx, removeDraft } from './shared.jsx';

export const DETAIL_FIELDS = {
  chemical: [
    { name: 'serviceType', label: 'Chemical service type', type: 'select', options: CHEMICAL_TYPES, full: true },
    { name: 'startLevel', label: 'Starting / natural level', type: 'select', options: LEVELS },
    { name: 'targetLevel', label: 'Target level', type: 'select', options: LEVELS },
    { name: 'resultNotes', label: 'Result notes', type: 'multiline' },
    { name: 'nextTime', label: 'What to do next time', type: 'multiline' },
  ],
  cut: [
    { name: 'cutStyle', label: 'Cut style', placeholder: 'e.g., Straight cut, layers' },
    { name: 'lengthRemoved', label: 'Length removed', placeholder: 'e.g., 2 inches' },
    { name: 'guards', label: 'Guard / clipper numbers', placeholder: 'e.g., #2 sides, #4 top' },
    { name: 'styling', label: 'Styling done', placeholder: 'e.g., Soft blow-dry' },
    { name: 'cutNotes', label: 'Cut notes', type: 'multiline' },
  ],
  treatment: [
    { name: 'treatmentType', label: 'Treatment type', placeholder: 'e.g., Deep conditioning, keratin' },
    { name: 'treatmentBrand', label: 'Product brand used' },
    { name: 'treatmentTime', label: 'Processing time (minutes)', type: 'number', min: 0 },
    { name: 'aftercare', label: 'Aftercare advice given', type: 'multiline' },
  ],
  threading: [
    {
      name: 'areas', label: 'Areas done', type: 'tags',
      options: ['Eyebrows', 'Upper Lip', 'Chin', 'Forehead', 'Sides', 'Full Face'],
      helper: 'Choose the areas or type another area and press Enter.',
    },
    { name: 'shapeNotes', label: 'Shape notes', type: 'multiline' },
  ],
  facial: [
    { name: 'facialType', label: 'Facial type', placeholder: 'e.g., Hydrating' },
    { name: 'skinConcerns', label: 'Skin type / concerns', placeholder: 'e.g., Dry skin, redness' },
    { name: 'facialProducts', label: 'Products used', type: 'multiline' },
    { name: 'reactions', label: 'Reactions', type: 'multiline' },
    { name: 'recommendations', label: 'Recommendations', type: 'multiline' },
  ],
  makeup: [
    { name: 'occasion', label: 'Occasion', placeholder: 'e.g., Bridal, party' },
    { name: 'look', label: 'Look / style', placeholder: 'e.g., Soft glam' },
    { name: 'foundation', label: 'Foundation shade' },
    { name: 'lashes', label: 'Lashes' },
    { name: 'makeupProducts', label: 'Products and shades used', type: 'multiline' },
  ],
  other: [],
};

export const kindLabel = (kind) => CATEGORY_KINDS.find((k) => k.value === kind)?.label || 'Other';

export function recordKinds(data, record) {
  const kinds = [];
  const add = (k) => { if (k && !kinds.includes(k)) kinds.push(k); };
  const category = data.categories.find((c) => c.id === record.categoryId);
  add(category?.kind || record.kind);
  (record.services || []).forEach((s) => {
    const c = data.categories.find((x) => x.id === s.categoryId);
    add(s.kind || c?.kind);
  });
  return kinds;
}

export function newItem(role = 'color') {
  return {
    id: uid(), role, productId: '', brand: '', shade: '', amount: '',
    unit: role === 'developer' ? 'ml' : role === 'product' ? 'unit' : 'g',
  };
}

export function newFormula(index = 0) {
  return {
    id: uid(), name: `Bowl ${index + 1}`, developerBrand: '', developerVolume: '',
    mixingRatio: '', lightener: '', processingTime: '', heat: false, placement: '', foils: '',
    items: [newItem('color')],
  };
}

const ROLE_LABELS = { color: 'Color / toner', developer: 'Developer', lightener: 'Lightener', product: 'Product' };

export function ProductUsage({ item, onChange, onDelete, general = false, errors = {}, label }) {
  const app = useApp();
  const { data } = app;
  const role = general ? 'product' : item.role || 'color';
  const selected = data.products.find((p) => p.id === item.productId) || null;

  const products = [...data.products].sort((a, b) => {
    const preferred = (p) => {
      if (role === 'developer') return p.type === 'Developer' ? 0 : 1;
      if (role === 'lightener') return p.type === 'Lightener/Bleach' ? 0 : 1;
      if (role === 'color') return ['Hair Color Tube', 'Toner'].includes(p.type) ? 0 : 1;
      return 0;
    };
    return preferred(a) - preferred(b) || productName(a).localeCompare(productName(b));
  });

  const choose = (p) => {
    if (!p) {
      onChange({ ...item, productId: '' });
      return;
    }
    onChange({
      ...item,
      productId: p.id,
      brand: p.brand || '',
      shade: [p.line, p.shade].filter(Boolean).join(' '),
      unit: ['g', 'ml', 'unit'].includes(p.unit) ? p.unit : 'unit',
    });
  };

  return (
    <Box sx={{ ...panelSx, bgcolor: 'background.default' }}>
      <Stack spacing={1.5}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Typography variant="body2" fontWeight={600}>{label || ROLE_LABELS[role] || 'Product'}</Typography>
          <IconButton size="small" color="error" aria-label={`Remove ${(label || ROLE_LABELS[role] || 'product').toLowerCase()}`} onClick={onDelete}>
            <DeleteOutline fontSize="small" />
          </IconButton>
        </Stack>
        <Autocomplete
          options={products}
          value={selected}
          onChange={(_, p) => choose(p)}
          getOptionLabel={(p) => productName(p)}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          renderOption={(props, p) => {
            const { key, ...rest } = props;
            return (
              <Box component="li" key={key} {...rest}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2">{productName(p)}</Typography>
                  <Typography variant="caption" color={isExpired(p) ? 'error.main' : 'text.secondary'}>
                    {p.type} · {round(p.quantity, 3)} in stock{isExpired(p) ? ' · Expired' : ''}
                  </Typography>
                </Box>
              </Box>
            );
          }}
          renderInput={(params) => (
            <TextField {...params} label="Inventory product"
              helperText={selected ? 'This amount will be deducted from inventory when saved.' : 'Select inventory to deduct stock, or enter product details manually.'} />
          )}
        />
        {selected && isExpired(selected) && <Alert severity="warning">This product expired on {app.date(selected.expiryDate)}.</Alert>}
        <Grid columns={2} gap={1.5}>
          <TextField label="Brand" value={item.brand || ''} onChange={(e) => onChange({ ...item, brand: e.target.value })}
            error={Boolean(errors.brand)} helperText={errors.brand || ''} />
          <TextField label={role === 'developer' ? 'Developer product / volume' : role === 'lightener' ? 'Lightener product' : 'Shade / product'}
            value={item.shade || ''} onChange={(e) => onChange({ ...item, shade: e.target.value })}
            placeholder={role === 'color' ? 'e.g., Majirel 6.6' : ''} />
        </Grid>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(100px, 130px)', gap: 1.5 }}>
          <TextField label="Amount used" type="number" value={item.amount ?? ''}
            onChange={(e) => onChange({ ...item, amount: e.target.value })}
            error={Boolean(errors.amount)} helperText={errors.amount || ''}
            slotProps={{ htmlInput: { min: 0, step: 'any', inputMode: 'decimal' } }} />
          <TextField select label="Unit" value={item.unit || 'g'} onChange={(e) => onChange({ ...item, unit: e.target.value })}
            error={Boolean(errors.unit)} helperText={errors.unit || ''}>
            <MenuItem value="g">g</MenuItem>
            <MenuItem value="ml">ml</MenuItem>
            <MenuItem value="unit">units</MenuItem>
            {item.unit && !['g', 'ml', 'unit'].includes(item.unit) && <MenuItem value={item.unit}>{item.unit}</MenuItem>}
          </TextField>
        </Box>
        {selected && num(item.amount) > 0 && (
          <Typography variant="caption" color="text.secondary">
            Uses {round(usageInUnits(selected, item.amount, item.unit), 3)} inventory units.
            {' '}Available now: {round(selected.quantity, 3)}.
          </Typography>
        )}
      </Stack>
    </Box>
  );
}

const FORMULA_FIELDS = [
  { name: 'name', label: 'Bowl / formula name', required: true, full: true, placeholder: 'e.g., Bowl 1 — Roots' },
  { name: 'developerBrand', label: 'Developer brand' },
  { name: 'developerVolume', label: 'Developer volume', type: 'select', options: ['10 vol', '20 vol', '30 vol', '40 vol'] },
  { name: 'mixingRatio', label: 'Mixing ratio', placeholder: 'e.g., 1:1.5' },
  { name: 'lightener', label: 'Lightener used' },
  { name: 'processingTime', label: 'Processing time (minutes)', type: 'number', min: 0 },
  { name: 'placement', label: 'Placement technique', placeholder: 'e.g., Foils, babylights, freehand' },
  { name: 'foils', label: 'Number of foils', type: 'number', min: 0 },
  { name: 'heat', label: 'Heat used', type: 'select', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
];

export { FORMULA_FIELDS };

export function FormulaEditor({ formulas, setFormulas, errors = {} }) {
  const app = useApp();

  const update = (id, fn) => setFormulas((list) => list.map((f) => (f.id === id ? fn(f) : f)));

  return (
    <Stack spacing={2}>
      {formulas.map((f, index) => {
        const items = f.items || [];
        const fe = errors[f.id] || {};
        const setItem = (itemId, next) => update(f.id, (prev) => {
          const old = (prev.items || []).find((i) => i.id === itemId);
          let result = { ...prev, items: (prev.items || []).map((i) => (i.id === itemId ? next : i)) };
          if (next.role === 'developer') {
            if (next.brand !== old?.brand) result.developerBrand = next.brand || '';
            if (next.shade !== old?.shade) {
              const m = String(next.shade || '').match(/\b(10|20|30|40)\s*vol/i);
              if (m) result.developerVolume = `${m[1]} vol`;
            }
          }
          if (next.role === 'lightener' && (next.brand !== old?.brand || next.shade !== old?.shade)) {
            result.lightener = [next.brand, next.shade].filter(Boolean).join(' ');
          }
          return result;
        });

        return (
          <Box key={f.id} sx={{ ...panelSx, borderColor: 'primary.light' }}>
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="h6" sx={{ fontSize: 18 }}>{f.name || `Bowl ${index + 1}`}</Typography>
                <IconButton aria-label={`Delete bowl ${index + 1}`} color="error"
                  onClick={() => removeDraft(app, 'Delete this formula?', () => setFormulas((list) => list.filter((x) => x.id !== f.id)))}>
                  <DeleteOutline />
                </IconButton>
              </Stack>

              {['color', 'developer', 'lightener'].map((role) => {
                const group = items.filter((i) => (i.role || 'color') === role
                  || (role === 'color' && !['color', 'developer', 'lightener'].includes(i.role || 'color')));
                return (
                  <Stack key={role} spacing={1.5}>
                    {group.map((item, j) => (
                      <ProductUsage
                        key={item.id}
                        item={item}
                        label={`${ROLE_LABELS[role]} ${group.length > 1 ? j + 1 : ''}`.trim()}
                        errors={errors[item.id] || {}}
                        onChange={(next) => setItem(item.id, next)}
                        onDelete={() => removeDraft(app, 'Remove this product?', () => update(f.id, (prev) => ({
                          ...prev, items: prev.items.filter((i) => i.id !== item.id),
                        })))}
                      />
                    ))}
                  </Stack>
                );
              })}

              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {['color', 'developer', 'lightener'].map((role) => (
                  <Button key={role} variant="outlined" size="small" startIcon={<Add />}
                    onClick={() => update(f.id, (prev) => {
                      const item = newItem(role);
                      if (role === 'developer') {
                        item.brand = prev.developerBrand || '';
                        item.shade = prev.developerVolume || '';
                      }
                      if (role === 'lightener' && prev.lightener) item.brand = prev.lightener;
                      return { ...prev, items: [...(prev.items || []), item] };
                    })}>
                    {role === 'color' ? 'Color / toner' : role === 'developer' ? 'Developer usage' : 'Lightener usage'}
                  </Button>
                ))}
              </Stack>

              <Fields
                fields={FORMULA_FIELDS.map((field) => {
                  const linkedDeveloper = items.some((i) => i.role === 'developer' && i.productId);
                  const linkedLightener = items.some((i) => i.role === 'lightener' && i.productId);
                  if ((linkedDeveloper && ['developerBrand', 'developerVolume'].includes(field.name))
                    || (linkedLightener && field.name === 'lightener')) {
                    return { ...field, disabled: true, helper: 'Change the inventory product above to update this field.' };
                  }
                  return field;
                })}
                values={{ ...f, heat: f.heat ? 'yes' : 'no' }}
                errors={fe}
                onChange={(updater) => update(f.id, (prev) => {
                  const base = { ...prev, heat: prev.heat ? 'yes' : 'no' };
                  const next = typeof updater === 'function' ? updater(base) : updater;
                  const result = { ...next, heat: next.heat === 'yes' };
                  // Keep a single developer or lightener item consistent with the bowl's summary fields.
                  result.items = (prev.items || []).map((item) => {
                    const copy = { ...item };
                    if (item.productId) return copy;
                    if (item.role === 'developer' && prev.items.filter((i) => i.role === 'developer').length === 1) {
                      if (next.developerBrand !== prev.developerBrand) copy.brand = next.developerBrand;
                      if (next.developerVolume !== prev.developerVolume) copy.shade = next.developerVolume;
                    }
                    if (item.role === 'lightener' && prev.items.filter((i) => i.role === 'lightener').length === 1
                      && next.lightener !== prev.lightener) {
                      copy.brand = next.lightener;
                      copy.shade = '';
                    }
                    return copy;
                  });
                  return result;
                })}
              />
              <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
                {['Foils', 'Babylights', 'Freehand', 'Teasy lights', 'Roots', 'Lengths'].map((p) => (
                  <Chip key={p} label={p} onClick={() => update(f.id, (prev) => ({ ...prev, placement: p }))}
                    color={f.placement === p ? 'primary' : 'default'} variant={f.placement === p ? 'filled' : 'outlined'}
                    sx={{ height: 34 }} />
                ))}
              </Stack>
            </Stack>
          </Box>
        );
      })}
      <Box>
        <Button variant="outlined" startIcon={<Add />} onClick={() => setFormulas((list) => [...list, newFormula(list.length)])}>
          Add bowl / formula
        </Button>
      </Box>
    </Stack>
  );
}
