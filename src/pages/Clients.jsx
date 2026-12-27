import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardActionArea, Chip, IconButton, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import PeopleOutline from '@mui/icons-material/PeopleOutline';
import PersonAddAlt from '@mui/icons-material/PersonAddAlt';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';
import { useApp } from '../context.jsx';
import {
  PageHeader, Section, StatCard, Empty, Grid, SearchField, ClientAvatar, ContactButtons,
  Fields, validateFields, FormDialog,
} from '../components/common.jsx';
import {
  Fold, LEVELS, PATCH_FIELDS, CONSENT_FIELDS, PhotoGallery, allTags, matchClient,
  panelSx, pastDateValidator, removeDraft, sortClients,
} from '../components/clients/shared.jsx';
import { REFERRALS, SKIN_TYPES } from '../lib/constants.js';
import { clientStats, saveClient } from '../lib/domain.js';
import { uid, today, sum } from '../lib/utils.js';

const BASIC_FIELDS = [
  { name: 'name', label: 'Full name', required: true, full: true, autoFocus: true },
  {
    name: 'phone', label: 'Phone number', type: 'tel',
    validate: (v) => (/^[+\d\s().-]+$/.test(String(v)) ? '' : 'Enter a valid phone number.'),
  },
  { name: 'email', label: 'Email', type: 'email' },
];

const PERSONAL_FIELDS = [
  { name: 'photo', label: 'Profile photo', type: 'image' },
  { name: 'birthday', label: 'Birthday', type: 'date', validate: pastDateValidator },
  { name: 'referral', label: 'How they found the salon', type: 'select', options: REFERRALS },
  { name: 'address', label: 'Address (optional)', type: 'multiline', rows: 2 },
];

const HEALTH_FIELDS = [
  { name: 'allergies', label: 'Allergies / sensitivities', type: 'multiline', placeholder: 'e.g., PPD, latex, fragrances' },
  { name: 'skinType', label: 'Skin type', type: 'select', options: SKIN_TYPES },
  { name: 'medicalNotes', label: 'Medical notes', type: 'multiline' },
];

const HAIR_FIELDS = [
  { name: 'level', label: 'Natural hair level (1–10)', type: 'select', options: LEVELS },
  { name: 'texture', label: 'Hair texture', type: 'select', options: ['Fine', 'Medium', 'Coarse'] },
  { name: 'density', label: 'Density', type: 'select', options: ['Low', 'Medium', 'High'] },
  { name: 'porosity', label: 'Porosity', type: 'select', options: ['Low', 'Medium', 'High'] },
  { name: 'scalp', label: 'Scalp condition', type: 'select', options: ['Normal', 'Dry', 'Oily', 'Sensitive', 'Flaky', 'Irritated'] },
  { name: 'grey', label: 'Percentage of grey', type: 'number', min: 0, max: 100 },
];

const NOTES_FIELDS = [
  { name: 'notes', label: 'General notes and preferences', type: 'multiline', rows: 3, placeholder: 'e.g., likes cool tones, sensitive scalp' },
];

const clone = (v) => structuredClone(v);

function mergeEntries(latest = [], original = [], edited = []) {
  const originals = new Map(original.map((x) => [x.id, x]));
  const edits = new Map(edited.map((x) => [x.id, x]));
  const result = latest.filter((x) => !(originals.has(x.id) && !edits.has(x.id)));
  for (const item of edited) {
    const before = originals.get(item.id);
    if (before && JSON.stringify(before) === JSON.stringify(item)) continue;
    const i = result.findIndex((x) => x.id === item.id);
    if (i >= 0) result[i] = { ...result[i], ...item };
    else result.push(item);
  }
  return result;
}

function EntryEditor({ entries, setEntries, fields, errors, prefix, defaults, addLabel, itemLabel }) {
  const app = useApp();
  return (
    <Stack spacing={1.5}>
      {entries.map((entry, i) => (
        <Box key={entry.id} sx={panelSx}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography fontWeight={600}>{itemLabel} {i + 1}</Typography>
            <IconButton
              aria-label={`Delete ${itemLabel.toLowerCase()} ${i + 1}`}
              color="error"
              onClick={() => removeDraft(app, `Delete this ${itemLabel.toLowerCase()}?`, () => setEntries((list) => list.filter((x) => x.id !== entry.id)))}
            ><DeleteOutline /></IconButton>
          </Stack>
          <Fields
            fields={fields}
            values={entry}
            errors={errors[`${prefix}-${entry.id}`] || {}}
            onChange={(updater) => setEntries((list) => list.map((x) => {
              if (x.id !== entry.id) return x;
              return typeof updater === 'function' ? updater(x) : updater;
            }))}
          />
        </Box>
      ))}
      <Box>
        <Button variant="outlined" startIcon={<Add />} onClick={() => setEntries((list) => [...list, { id: uid(), ...defaults() }])}>
          {addLabel}
        </Button>
      </Box>
    </Stack>
  );
}

export function ClientForm(props) {
  const app = useApp();
  if (props.id && !app.data.clients.some((c) => c.id === props.id)) {
    return (
      <FormDialog title="Client not found" onClose={props.onClose} hideSubmit>
        <Empty title="This client is no longer available" />
      </FormDialog>
    );
  }
  return <ClientFormInner {...props} />;
}

function ClientFormInner({ id, initial = {}, onSaved, onClose }) {
  const app = useApp();
  const { data } = app;
  const [baseline] = useState(() => {
    const existing = id ? data.clients.find((c) => c.id === id) : null;
    const { hair: initialHair, ...rest } = clone(initial || {});
    const client = existing ? clone(existing) : {
      name: '', phone: '', email: '', birthday: '', address: '', referral: '', photo: '',
      allergies: '', skinType: '', medicalNotes: '', notes: '', tags: ['New'], consents: [],
      ...rest,
    };
    const hair = (id && data.hair_profiles.find((h) => h.clientId === id))
      || initialHair || { level: '', texture: '', density: '', porosity: '', scalp: '', grey: '' };
    return {
      client,
      hair: clone(hair),
      patches: id ? clone(data.patch_tests.filter((p) => p.clientId === id)) : [],
      photos: id ? clone(data.photos.filter((p) => p.clientId === id)) : [],
    };
  });
  const [values, setValues] = useState(() => clone(baseline.client));
  const [hair, setHair] = useState(() => clone(baseline.hair));
  const [patches, setPatches] = useState(() => clone(baseline.patches));
  const [photos, setPhotos] = useState(() => clone(baseline.photos));
  const [errors, setErrors] = useState({});
  const [hairErrors, setHairErrors] = useState({});
  const [entryErrors, setEntryErrors] = useState({});
  const [expanded, setExpanded] = useState({});

  const consents = values.consents || [];
  const setConsents = (updater) => setValues((prev) => ({
    ...prev,
    consents: typeof updater === 'function' ? updater(prev.consents || []) : updater,
  }));

  const tagOptions = useMemo(
    () => [...new Set(['VIP', 'Regular', 'New', ...allTags(data)])],
    [data],
  );
  const tagFields = [{ name: 'tags', label: 'Tags', type: 'tags', options: tagOptions }];

  const duplicate = data.clients.find((c) => {
    if (c.id === id) return false;
    const email = String(values.email || '').trim().toLowerCase();
    const phone = String(values.phone || '').replace(/\D/g, '');
    return (email && String(c.email || '').trim().toLowerCase() === email)
      || (phone.length >= 7 && String(c.phone || '').replace(/\D/g, '') === phone);
  });

  const foldProps = (key) => ({
    expanded: Boolean(expanded[key]),
    onChange: (v) => setExpanded((prev) => ({ ...prev, [key]: v })),
  });

  const submit = async () => {
    const normalized = {
      ...values,
      name: String(values.name || '').trim(),
      phone: String(values.phone || '').trim(),
      email: String(values.email || '').trim(),
    };
    const errs = validateFields([...BASIC_FIELDS, ...PERSONAL_FIELDS, ...HEALTH_FIELDS, ...NOTES_FIELDS], normalized);
    const hErrs = validateFields(HAIR_FIELDS, hair);
    const eErrs = {};
    patches.forEach((p) => {
      const e = validateFields(PATCH_FIELDS, p);
      if (Object.keys(e).length) eErrs[`patch-${p.id}`] = e;
    });
    consents.forEach((c) => {
      const e = validateFields(CONSENT_FIELDS, c);
      if (Object.keys(e).length) eErrs[`consent-${c.id}`] = e;
    });
    setErrors(errs);
    setHairErrors(hErrs);
    setEntryErrors(eErrs);
    const count = Object.keys(errs).length + Object.keys(hErrs).length + Object.keys(eErrs).length;
    if (count) {
      setExpanded((prev) => ({
        ...prev,
        personal: prev.personal || PERSONAL_FIELDS.some((f) => errs[f.name]),
        health: prev.health || HEALTH_FIELDS.some((f) => errs[f.name]),
        hair: prev.hair || Object.keys(hErrs).length > 0,
        patches: prev.patches || Object.keys(eErrs).some((k) => k.startsWith('patch-')),
        consents: prev.consents || Object.keys(eErrs).some((k) => k.startsWith('consent-')),
      }));
      throw new Error('Please correct the highlighted fields before saving.');
    }

    const saved = await app.run((tx) => {
      const current = id ? tx.get('clients', id) : null;
      if (id && !current) throw new Error('This client no longer exists.');
      const changes = {};
      if (current) {
        for (const key of Object.keys(normalized)) {
          if (key !== 'consents' && JSON.stringify(normalized[key]) !== JSON.stringify(baseline.client[key])) {
            changes[key] = normalized[key];
          }
        }
      }
      const client = current ? {
        ...current,
        ...changes,
        consents: mergeEntries(current.consents || [], baseline.client.consents || [], consents),
      } : { ...normalized, id: normalized.id || uid() };

      const currentHair = id ? tx.find('hair_profiles', (h) => h.clientId === id)[0] : null;
      const hairChanged = !current || JSON.stringify(hair) !== JSON.stringify(baseline.hair);
      let hairToSave;
      if (hairChanged) {
        hairToSave = { ...(currentHair || {}), ...hair };
        if (currentHair) {
          hairToSave = { ...currentHair };
          for (const f of HAIR_FIELDS) {
            if (JSON.stringify(hair[f.name]) !== JSON.stringify(baseline.hair[f.name])) hairToSave[f.name] = hair[f.name];
          }
        }
        for (const key of ['level', 'grey']) {
          const v = hairToSave[key];
          hairToSave[key] = v === '' || v == null ? '' : Number(v);
        }
      }
      const result = saveClient(tx, client, hairToSave);
      const demo = result.demo ? { demo: true } : {};

      const sync = (table, original, edited) => {
        const originalMap = new Map(original.map((x) => [x.id, x]));
        const editedIds = new Set(edited.map((x) => x.id));
        original.forEach((x) => {
          if (!editedIds.has(x.id)) tx.delete(table, x.id);
        });
        edited.forEach((x) => {
          const before = originalMap.get(x.id);
          if (before && JSON.stringify(before) === JSON.stringify(x)) return;
          const latest = tx.get(table, x.id);
          tx.put(table, { ...(latest || {}), ...x, clientId: result.id, ...demo });
        });
      };
      sync('patch_tests', baseline.patches, patches.map((p) => ({ ...p, product: String(p.product || '').trim() })));
      sync('photos', baseline.photos, photos);
      return result;
    }, { message: id ? 'Client updated' : 'Client added', throwError: true });

    if (saved) {
      onSaved?.(saved);
      onClose();
    }
  };

  return (
    <FormDialog title={id ? 'Edit client' : 'New client'} onClose={onClose} onSubmit={submit}
      submitLabel={id ? 'Save changes' : 'Add client'} maxWidth="md">
      <Stack spacing={2}>
        <Fields fields={BASIC_FIELDS} values={values} onChange={setValues} errors={errors} />
        {duplicate && (
          <Alert severity="warning">
            {duplicate.name} already has the same phone number or email. Check for a duplicate before saving.
          </Alert>
        )}
        <Fields fields={tagFields} values={values} onChange={setValues} errors={errors} />
        <Typography variant="body2" color="text.secondary">
          Add any further details now, or complete the profile later.
        </Typography>

        <Fold title="Personal details and photo" subtitle="Profile photo, birthday, address and referral" {...foldProps('personal')}>
          <Fields fields={PERSONAL_FIELDS} values={values} onChange={setValues} errors={errors} />
        </Fold>
        <Fold title="Skin, allergies and health" subtitle="Allergies, skin type and medical notes" {...foldProps('health')}>
          <Fields fields={HEALTH_FIELDS} values={values} onChange={setValues} errors={errors} />
        </Fold>
        <Fold title="Hair profile" subtitle="Level, texture, density, porosity, scalp and grey" {...foldProps('hair')}>
          <Fields fields={HAIR_FIELDS} values={hair} onChange={setHair} errors={hairErrors} />
        </Fold>
        <Fold title="Notes and preferences" {...foldProps('notes')}>
          <Fields fields={NOTES_FIELDS} values={values} onChange={setValues} errors={errors} />
        </Fold>
        <Fold title={`Patch tests (${patches.length})`} {...foldProps('patches')}>
          <EntryEditor entries={patches} setEntries={setPatches} fields={PATCH_FIELDS} errors={entryErrors}
            prefix="patch" defaults={() => ({ date: today(), product: '', result: 'Pass', notes: '' })}
            addLabel="Add patch test" itemLabel="Patch test" />
        </Fold>
        <Fold title={`Consents and waivers (${consents.length})`} {...foldProps('consents')}>
          <EntryEditor entries={consents} setEntries={setConsents} fields={CONSENT_FIELDS} errors={entryErrors}
            prefix="consent" defaults={() => ({ date: today(), type: 'Chemical services', note: '', signature: '' })}
            addLabel="Add consent" itemLabel="Consent" />
        </Fold>
        <Fold title={`Before and after photos (${photos.length})`} {...foldProps('photos')}>
          <PhotoGallery
            photos={photos}
            onAdd={(p) => setPhotos((list) => [...list, p])}
            onDelete={(p) => removeDraft(app, 'Delete this photo?', () => setPhotos((list) => list.filter((x) => x.id !== p.id)))}
          />
        </Fold>
      </Stack>
    </FormDialog>
  );
}

export default function Clients() {
  const app = useApp();
  const { data, params } = app;
  const [query, setQuery] = useState(params?.search || '');
  const [tag, setTag] = useState(params?.tag || '');
  const [sort, setSort] = useState('lastVisit');

  const stats = useMemo(() => {
    const map = new Map(data.clients.map((c) => [c.id, clientStats(data, c.id)]));
    return (id) => map.get(id) || { visits: 0, spent: 0, lastVisit: '', average: 0 };
  }, [data]);

  const tags = useMemo(() => allTags(data), [data]);
  const clients = useMemo(() => sortClients(
    data,
    data.clients.filter((c) => matchClient(c, query) && (!tag || (c.tags || []).includes(tag))),
    sort,
    stats,
  ), [data, query, tag, sort, stats]);

  const addClient = () => app.open('clientForm', {
    onSaved: (client) => app.go('client', { id: client.id }),
  });

  return (
    <Box>
      <PageHeader
        title="Clients"
        subtitle="Your clients, their preferences and every visit."
        actions={<Button variant="contained" startIcon={<PersonAddAlt />} onClick={addClient}>Add client</Button>}
      />
      <Stack spacing={2.5}>
        <Grid columns={3} sx={{ gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }}>
          <StatCard label="Total clients" value={data.clients.length} icon={<PeopleOutline />} />
          <StatCard label="VIP clients" value={data.clients.filter((c) => (c.tags || []).some((t) => t.toLowerCase() === 'vip')).length} />
          <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
            <StatCard label="Total client spending" value={app.money(sum(data.clients, (c) => stats(c.id).spent))} />
          </Box>
        </Grid>

        <Section>
          <Stack spacing={2}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', md: 'minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)' }, gap: 1.5 }}>
              <SearchField value={query} onChange={setQuery} placeholder="Search name, phone or email" sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }} />
              <TextField select label="Filter by tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                <MenuItem value="">All tags</MenuItem>
                {[...new Set([...tags, ...(tag ? [tag] : [])])].map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
              </TextField>
              <TextField select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
                <MenuItem value="lastVisit">Last visit (newest first)</MenuItem>
                <MenuItem value="name">Name (A–Z)</MenuItem>
              </TextField>
            </Box>
            <Typography variant="body2" color="text.secondary">
              {clients.length} {clients.length === 1 ? 'client' : 'clients'}
            </Typography>
          </Stack>
        </Section>

        {clients.length ? (
          <Grid sx={{ gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2, minmax(0,1fr))', lg: 'repeat(3, minmax(0,1fr))' } }}>
            {clients.map((c) => {
              const s = stats(c.id);
              return (
                <Card key={c.id} sx={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <CardActionArea onClick={() => app.go('client', { id: c.id })} sx={{ p: 2, flex: 1, alignItems: 'stretch', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start' }}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: '100%' }}>
                      <ClientAvatar client={c} size={52} />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="h6" component="h2" sx={{ fontSize: 19, overflowWrap: 'anywhere' }}>{c.name}</Typography>
                        <Typography variant="body2" color="text.secondary" noWrap>{c.phone || c.email || 'No contact details'}</Typography>
                        {c.phone && c.email && <Typography variant="caption" color="text.secondary" component="div" noWrap>{c.email}</Typography>}
                      </Box>
                      {c.allergies && <WarningAmberOutlined color="warning" titleAccess={`Allergies: ${c.allergies}`} />}
                    </Stack>
                    <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" sx={{ mt: 1.5, width: '100%' }}>
                      {(c.tags || []).map((t) => <Chip key={t} label={t} size="small" sx={{ bgcolor: 'soft.main' }} />)}
                    </Stack>
                    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 1, mt: 2, width: '100%' }}>
                      {[
                        ['Visits', s.visits],
                        ['Spent', app.money(s.spent)],
                        ['Last visit', s.lastVisit ? app.date(s.lastVisit) : '—'],
                      ].map(([label, value]) => (
                        <Box key={label} sx={{ minWidth: 0 }}>
                          <Typography variant="caption" color="text.secondary">{label}</Typography>
                          <Typography variant="body2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{value}</Typography>
                        </Box>
                      ))}
                    </Box>
                  </CardActionArea>
                  <Box sx={{ px: 1.5, py: 0.75, borderTop: 1, borderColor: 'divider' }}>
                    <ContactButtons client={c} compact />
                  </Box>
                </Card>
              );
            })}
          </Grid>
        ) : (
          <Section>
            <Empty
              icon={<PeopleOutline />}
              title={data.clients.length ? 'No matching clients' : 'Add your first client'}
              description={data.clients.length ? 'Try another search or choose a different tag.' : 'Create a client profile to keep track of visits, preferences and formulas.'}
              action={data.clients.length
                ? <Button variant="outlined" onClick={() => { setQuery(''); setTag(''); }}>Clear filters</Button>
                : <Button variant="contained" onClick={addClient}>Add client</Button>}
            />
          </Section>
        )}
      </Stack>
    </Box>
  );
}
