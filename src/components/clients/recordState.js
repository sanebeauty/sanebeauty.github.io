import {
  appointmentServices, findById, loadServiceRecord, recordTitle, serviceSnapshot, sortRecordsDesc,
} from '../../lib/domain.js';
import { BILL_BY_INVOICE } from '../../lib/invoices.js';
import { CHEMICAL_TYPES } from '../../lib/constants.js';
import { num, sum, today, nowTime, uid } from '../../lib/utils.js';

export function cleanSnapshot(s) {
  const { id, appointmentId, demo, ...rest } = s;
  return rest;
}

export function getDeposits(data, record) {
  if (!record) return [];
  return data.payments.filter((p) => p.kind === 'deposit' && (
    (record.appointmentId && p.appointmentId === record.appointmentId)
    || (record.id && p.recordId === record.id && !p.appointmentId)
  ));
}

export function blankRecord(clientId = '') {
  return {
    record: {
      clientId, appointmentId: '', date: today(), time: nowTime(),
      categoryId: '', categoryName: '', kind: '', services: [],
      price: '', discount: 0, tip: 0, paymentMethod: 'Cash', duration: '', notes: '', details: {},
    },
    formulas: [], usage: [], photos: [],
  };
}

export function copyRecord(data, id) {
  const loaded = loadServiceRecord(data, id);
  if (!loaded) return null;
  const strip = (obj) => {
    const { id: _id, recordId: _recordId, formulaId: _formulaId, demo: _demo, createdAt: _createdAt, ...rest } = obj;
    return rest;
  };
  const item = (i) => ({
    ...strip(i), id: uid(),
    productId: i.productId && findById(data.products, i.productId) ? i.productId : '',
  });
  return {
    record: {
      ...strip(loaded.record),
      date: today(), time: nowTime(), appointmentId: '',
      paymentMethod: loaded.record.paymentMethod === BILL_BY_INVOICE ? 'Cash' : loaded.record.paymentMethod,
      details: structuredClone(loaded.record.details || {}),
    },
    formulas: loaded.formulas.map((f) => ({
      ...strip(f), id: uid(), items: (f.items || []).map(item),
    })),
    usage: loaded.usage.map(item),
    photos: [],
  };
}

export function suggestDetails(data, record, services) {
  const details = { ...(record.details || {}) };
  const client = findById(data.clients, record.clientId);
  const hair = data.hair_profiles.find((h) => h.clientId === record.clientId);
  for (const s of services) {
    const kind = s.kind || findById(data.categories, s.categoryId)?.kind;
    if (kind === 'chemical') {
      if (!details.serviceType) {
        const match = CHEMICAL_TYPES.find((t) => s.name.toLowerCase().startsWith(t.toLowerCase()));
        if (match) details.serviceType = match;
      }
      if ((details.startLevel === '' || details.startLevel == null) && hair?.level) details.startLevel = hair.level;
    }
    if (kind === 'cut' && !details.cutStyle) details.cutStyle = s.name;
    if (kind === 'treatment' && !details.treatmentType) details.treatmentType = s.name;
    if (kind === 'facial') {
      if (!details.facialType) details.facialType = s.name;
      if (!details.skinConcerns && client?.skinType) details.skinConcerns = client.skinType;
    }
    if (kind === 'threading' && !(details.areas || []).length) details.areas = [s.name];
    if (kind === 'makeup' && !details.occasion) {
      if (/bridal/i.test(s.name)) details.occasion = 'Bridal';
      else if (/party/i.test(s.name)) details.occasion = 'Party';
      else if (/engagement/i.test(s.name)) details.occasion = 'Engagement';
    }
  }
  return details;
}

export function initialRecord(data, { id, clientId, appointmentId, repeatId }) {
  if (id) {
    const loaded = loadServiceRecord(data, id);
    if (!loaded) return { error: 'This service record is no longer available.' };
    return loaded;
  }
  if (repeatId) {
    const copied = copyRecord(data, repeatId);
    if (!copied) return { error: 'The service record to repeat is no longer available.' };
    if (appointmentId) {
      const a = findById(data.appointments, appointmentId);
      if (a) {
        copied.record = {
          ...copied.record, appointmentId: a.id, clientId: a.clientId, date: a.date, time: a.time,
        };
      }
    }
    return copied;
  }
  if (appointmentId) {
    const existing = data.service_records.find((r) => r.appointmentId === appointmentId);
    if (existing) return loadServiceRecord(data, existing.id);
    const a = findById(data.appointments, appointmentId);
    if (!a || a.type === 'block') return { error: 'This appointment is no longer available.' };
    const services = appointmentServices(data, a.id).map(cleanSnapshot);
    const first = services[0];
    const state = blankRecord(a.clientId);
    state.record = {
      ...state.record,
      appointmentId: a.id,
      date: a.date,
      time: a.time || '',
      categoryId: first?.categoryId || '',
      categoryName: first?.categoryName || '',
      kind: first?.kind || '',
      services,
      price: a.price ?? sum(services, (s) => s.price),
      duration: a.duration || sum(services, (s) => s.duration),
      notes: a.notes || '',
    };
    state.record.details = suggestDetails(data, state.record, services);
    return state;
  }
  return blankRecord(clientId || '');
}

export function makeCustomService(data, categoryId, name, price, duration) {
  const c = findById(data.categories, categoryId);
  return {
    serviceId: '', name: name.trim(), price: num(price), duration: num(duration),
    categoryId, categoryName: c?.name || 'Other', kind: c?.kind || 'other',
  };
}

export { recordTitle, serviceSnapshot, sortRecordsDesc };
