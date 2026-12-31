import { uid, num, round, sum, today, addDays, addMonths, minutes, diffDays, toDate, ymd } from './utils.js';
import { getSettings } from './store.js';
import { BILL_BY_INVOICE, findInvoice, invoiceAllocations, newInvoice, saveInvoice } from './invoices.js';

// ---------- Lookups and derived information ----------

export const findById = (list = [], id) => list.find((x) => x.id === id);
export const clientName = (data, id) => findById(data.clients, id)?.name || 'Unknown client';
export const productName = (p) => p ? [p.brand, p.line, p.shade].filter(Boolean).join(' ') || p.type : 'Unknown product';
export const sorted = (list = []) => [...list].sort((a, b) => num(a.order) - num(b.order));

export function serviceSnapshot(data, serviceOrId) {
  const s = typeof serviceOrId === 'string' ? findById(data.services, serviceOrId) : serviceOrId;
  if (!s) return null;
  const c = findById(data.categories, s.categoryId);
  return {
    serviceId: s.id, name: s.name, price: num(s.price), duration: num(s.duration),
    categoryId: s.categoryId, categoryName: c?.name || 'Other', kind: c?.kind || 'other',
  };
}

export function appointmentServices(data, appointmentId) {
  return data.appointment_services.filter((s) => s.appointmentId === appointmentId);
}
export function appointmentTitle(data, a) {
  if (!a) return '';
  if (a.type === 'block') return a.title || 'Blocked time';
  return appointmentServices(data, a.id).map((s) => s.name).join(', ') || 'Appointment';
}
export const recordTitle = (r) => (r?.services || []).map((s) => s.name).join(', ') || r?.categoryName || 'Service';
export const recordTotal = (r) => round(num(r.price) - num(r.discount) + num(r.tip));

export const isLowStock = (p) => num(p.quantity) <= num(p.minStock);
export const isExpired = (p) => Boolean(p.expiryDate && p.expiryDate < today());

export function sortRecordsDesc(records) {
  return [...records].sort((a, b) => `${b.date} ${b.time || ''}`.localeCompare(`${a.date} ${a.time || ''}`));
}
export function sortAppointments(list) {
  return [...list].sort((a, b) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`));
}

export function clientStats(data, clientId) {
  const records = sortRecordsDesc(data.service_records.filter((r) => r.clientId === clientId));
  const spent = sum(data.payments.filter((p) => p.clientId === clientId), (p) => p.amount);
  return {
    visits: records.length,
    spent,
    lastVisit: records[0]?.date || '',
    average: records.length ? round(sum(records, recordTotal) / records.length) : 0,
  };
}

export function nextBirthday(birthday, from = today()) {
  if (!birthday) return null;
  const [, m, d] = birthday.split('-').map(Number);
  if (!m || !d) return null;
  const year = Number(from.slice(0, 4));
  const make = (y) => {
    // Celebrate February 29 birthdays on February 28 in non-leap years.
    const last = new Date(y, m, 0).getDate();
    return ymd(new Date(y, m - 1, Math.min(d, last)));
  };
  let date = make(year);
  if (date < from) date = make(year + 1);
  return { date, days: diffDays(date, from) };
}

export function upcomingBirthdays(data, days = 7) {
  return data.clients
    .map((client) => ({ client, ...nextBirthday(client.birthday) }))
    .filter((x) => x.client.birthday && x.date && x.days < days)
    .sort((a, b) => a.days - b.days);
}

// ---------- Clients ----------

export function saveClient(tx, client, hair) {
  if (!client.name?.trim()) throw new Error('Enter the client’s full name.');
  const { hair: _ignored, ...clean } = client;
  const saved = tx.put('clients', {
    ...clean,
    id: client.id || uid(),
    name: client.name.trim(),
    tags: client.tags || [],
    consents: client.consents || [],
    createdAt: client.createdAt || today(),
  });
  if (hair) {
    const existing = tx.all('hair_profiles').find((h) => h.clientId === saved.id);
    tx.put('hair_profiles', {
      ...hair, id: existing?.id || `hair-${saved.id}`, clientId: saved.id,
      ...(saved.demo ? { demo: true } : {}),
    });
  }
  return saved;
}

// ---------- Service menu ----------

export function saveService(tx, service, reason = 'Price updated') {
  if (!service.name?.trim()) throw new Error('Enter a service name.');
  if (!service.categoryId || !tx.get('categories', service.categoryId)) throw new Error('Choose a category.');
  if (service.price === '' || num(service.price) < 0) throw new Error('Enter a valid price.');
  if (num(service.duration) <= 0) throw new Error('Enter a duration greater than zero.');
  const existing = service.id ? tx.get('services', service.id) : null;
  const siblings = tx.find('services', (s) => s.categoryId === service.categoryId);
  const saved = tx.put('services', {
    ...service,
    id: service.id || uid(),
    name: service.name.trim(),
    price: round(service.price),
    duration: num(service.duration),
    startingFrom: Boolean(service.startingFrom),
    active: service.active !== false,
    hidden: Boolean(service.hidden),
    order: service.order ?? (siblings.length ? Math.max(...siblings.map((s) => num(s.order))) + 1 : 0),
  });
  if (!existing || num(existing.price) !== saved.price || Boolean(existing.startingFrom) !== saved.startingFrom) {
    tx.put('service_price_history', {
      id: uid(), serviceId: saved.id, serviceName: saved.name, date: new Date().toISOString(),
      oldPrice: existing ? num(existing.price) : null, newPrice: saved.price,
      oldStartingFrom: existing ? Boolean(existing.startingFrom) : null,
      newStartingFrom: saved.startingFrom,
      reason: existing ? reason : 'Initial price',
    });
  }
  return saved;
}

export function deleteService(tx, id) {
  tx.delete('services', id);
  tx.deleteWhere('service_price_history', (h) => h.serviceId === id);
}

export function deleteCategory(tx, id) {
  tx.find('services', (s) => s.categoryId === id).forEach((s) => deleteService(tx, s.id));
  tx.delete('categories', id);
}

// ---------- Scheduling ----------

export function appointmentRange(a) {
  if (a.type === 'block' && a.allDay) return [0, 1440];
  const start = minutes(a.time);
  return [start, start + num(a.duration)];
}

export const isActiveAppointment = (a) => !['Cancelled', 'No-Show'].includes(a.status);

export function findConflicts(data, candidate, ignoreIds = []) {
  if (!isActiveAppointment(candidate)) return [];
  const [start, end] = appointmentRange(candidate);
  const list = data instanceof Array ? data : data.appointments || [];
  return list.filter((a) => {
    if (a.id === candidate.id || ignoreIds.includes(a.id) || a.date !== candidate.date) return false;
    if (!isActiveAppointment(a)) return false;
    const [s, e] = appointmentRange(a);
    return start < e && s < end;
  });
}

export function workingHoursIssue(data, candidate) {
  if (candidate.type === 'block') return '';
  const settings = getSettings(data);
  const day = toDate(candidate.date).getDay();
  const hours = settings.workingHours[day];
  if (!hours?.open) return 'The salon is closed on this day.';
  const [start, end] = appointmentRange(candidate);
  if (start < minutes(hours.start) || end > minutes(hours.end)) return 'This appointment is outside your working hours.';
  return '';
}

export function describeConflict(data, a) {
  return a.type === 'block'
    ? `${a.title || 'Blocked time'} on ${a.date}`
    : `${clientName(data, a.clientId)} on ${a.date} at ${a.time}`;
}

/**
 * Save one appointment or a recurring series.
 * options.repeat = { every: number, unit: 'weeks'|'days'|'months', count: number }
 * The whole series is rejected if any occurrence conflicts.
 */
export function saveAppointment(tx, appointment, services, options = {}) {
  const existing = appointment.id ? tx.get('appointments', appointment.id) : null;
  const base = {
    ...appointment,
    id: appointment.id || uid(),
    type: appointment.type || 'appointment',
    status: appointment.status || 'Booked',
    duration: num(appointment.duration),
    price: round(appointment.price),
    deposit: round(appointment.deposit),
  };
  if (base.type === 'block' && base.allDay) {
    base.time = '00:00';
    base.duration = 1440;
  }
  if (!base.date) throw new Error('Choose a date.');
  if (!base.time) throw new Error('Choose a start time.');
  if (base.duration <= 0) throw new Error('Duration must be greater than zero.');
  if (!base.allDay && minutes(base.time) + base.duration > 1440) throw new Error('The appointment must end before midnight.');
  if (base.type === 'appointment') {
    if (!base.clientId || !tx.get('clients', base.clientId)) throw new Error('Choose a client.');
    if (!services?.length) throw new Error('Choose at least one service.');
    if (base.price < 0 || base.deposit < 0) throw new Error('Price and deposit cannot be negative.');
    if (base.deposit > base.price) throw new Error('The deposit cannot be greater than the estimated price.');
  } else if (!base.title?.trim()) {
    throw new Error('Enter a reason for blocking this time.');
  }

  const occurrences = [base];
  const repeat = options.repeat;
  if (repeat && num(repeat.count) > 1) {
    const every = num(repeat.every);
    const count = num(repeat.count);
    if (every < 1 || !Number.isInteger(every)) throw new Error('Enter a valid repeat interval.');
    if (count > 52 || !Number.isInteger(count)) throw new Error('A recurring series can contain up to 52 appointments.');
    const seriesId = base.seriesId || uid();
    base.seriesId = seriesId;
    for (let i = 1; i < count; i++) {
      const date = repeat.unit === 'months'
        ? addMonths(base.date, every * i)
        : addDays(base.date, every * i * (repeat.unit === 'days' ? 1 : 7));
      occurrences.push({
        ...base, id: uid(), date, seriesId,
        // A deposit applies only to the first appointment in a series.
        deposit: 0,
        status: base.type === 'block' ? base.status : 'Booked',
      });
    }
  }

  for (const occurrence of occurrences) {
    const conflicts = findConflicts(tx.data, occurrence);
    if (conflicts.length) {
      throw new Error(`Scheduling conflict: ${describeConflict(tx.data, conflicts[0])}. Choose another time.`);
    }
    const hoursIssue = workingHoursIssue(tx.data, occurrence);
    if (hoursIssue && !options.allowOutsideHours) {
      throw new Error(`${hoursIssue} (${occurrence.date})`);
    }
    tx.put('appointments', occurrence);

    tx.deleteWhere('appointment_services', (s) => s.appointmentId === occurrence.id);
    if (occurrence.type === 'appointment') {
      services.forEach((s) => {
        const { id: _id, appointmentId: _a, ...snapshot } = s;
        tx.put('appointment_services', {
          ...snapshot, id: uid(), appointmentId: occurrence.id,
          ...(occurrence.demo ? { demo: true } : {}),
        });
      });
    }
    syncDeposit(tx, occurrence);
  }
  return existing ? tx.get('appointments', base.id) : tx.get('appointments', occurrences[0].id);
}

function syncDeposit(tx, appointment) {
  const id = `deposit-${appointment.id}`;
  const linked = tx.all('service_records').find((r) => r.appointmentId === appointment.id);
  const previous = tx.all('payments').find((p) => p.kind === 'deposit' && p.appointmentId === appointment.id);

  if (linked) {
    // Completed visits keep their recorded payments; edit the service record to change payment details.
    return;
  }
  if (appointment.type === 'appointment' && num(appointment.deposit) > 0) {
    tx.put('payments', {
      ...(previous || {}),
      id: previous?.id || id,
      date: appointment.depositDate || previous?.date || today(),
      amount: round(appointment.deposit),
      tip: 0,
      method: appointment.depositMethod || 'Cash',
      kind: 'deposit',
      category: 'Deposit',
      description: `Deposit — ${tx.find('appointment_services', (s) => s.appointmentId === appointment.id).map((s) => s.name).join(', ')}`,
      clientId: appointment.clientId,
      appointmentId: appointment.id,
      recordId: '',
      ...(appointment.demo ? { demo: true } : {}),
    });
  } else if (previous) {
    tx.delete('payments', previous.id);
  }
}

export function setAppointmentStatus(tx, id, status) {
  const a = tx.get('appointments', id);
  if (!a) throw new Error('Appointment not found.');
  const next = { ...a, status };
  const conflicts = findConflicts(tx.data, next);
  if (conflicts.length) throw new Error(`Scheduling conflict: ${describeConflict(tx.data, conflicts[0])}.`);
  tx.put('appointments', next);
}

export function deleteAppointment(tx, id) {
  const a = tx.get('appointments', id);
  if (!a) return;
  const linked = tx.all('service_records').find((r) => r.appointmentId === id);
  const invoice = findInvoice(tx.data, { appointmentId: id });
  if (invoice) tx.put('invoices', { ...invoice, appointmentId: '', recordId: linked?.id || '' });
  if (linked) {
    // Preserve the completed visit and all money received for it.
    tx.put('service_records', { ...linked, appointmentId: '' });
    tx.find('payments', (p) => p.appointmentId === id).forEach((p) => {
      tx.put('payments', { ...p, appointmentId: '', recordId: linked.id });
    });
  } else if (invoice) {
    // The deposit still counts toward the invoice that was sent for this appointment.
    tx.find('payments', (p) => p.appointmentId === id).forEach((p) => {
      tx.put('payments', { ...p, appointmentId: '', invoiceId: invoice.id });
    });
  } else {
    tx.deleteWhere('payments', (p) => p.appointmentId === id && p.kind === 'deposit');
  }
  tx.deleteWhere('appointment_services', (s) => s.appointmentId === id);
  tx.delete('appointments', id);
}

// ---------- Inventory ----------

export function usageInUnits(product, amount, unit) {
  if (!product) return 0;
  if (unit === 'unit') return round(num(amount), 4);
  const size = num(product.size) || 1;
  return round(num(amount) / size, 4);
}

export function adjustStock(tx, productId, change, reason, note = '', extra = {}) {
  const p = tx.get('products', productId);
  if (!p) throw new Error('Product not found.');
  const delta = round(change, 4);
  const balance = round(num(p.quantity) + delta, 4);
  if (balance < -0.00001) {
    throw new Error(`Not enough stock for ${productName(p)}. Available: ${round(p.quantity, 3)}; needed: ${round(-delta, 3)}.`);
  }
  tx.put('products', { ...p, quantity: Math.max(0, balance) });
  return tx.put('stock_movements', {
    id: uid(), productId, date: new Date().toISOString(),
    change: delta, balance: Math.max(0, balance), reason, note,
    ...(p.demo ? { demo: true } : {}),
    ...extra,
  });
}

/** Create or edit a product. Editing quantity records the difference as a stock movement. */
export function saveProduct(tx, product, purchase = null) {
  if (!product.brand?.trim()) throw new Error('Enter the product brand.');
  if (!product.type) throw new Error('Choose a product type.');
  if (num(product.size) <= 0) throw new Error('Enter a product size greater than zero.');
  if (num(product.quantity) < 0 || num(product.cost) < 0 || num(product.minStock) < 0) {
    throw new Error('Quantity, cost, and minimum stock cannot be negative.');
  }
  const existing = product.id ? tx.get('products', product.id) : null;
  const saved = tx.put('products', {
    ...product,
    id: product.id || uid(),
    brand: product.brand.trim(),
    size: num(product.size),
    quantity: round(product.quantity, 4),
    cost: round(product.cost),
    minStock: num(product.minStock),
  });
  const difference = round(saved.quantity - (existing ? num(existing.quantity) : 0), 4);
  if (!existing || difference !== 0) {
    tx.put('stock_movements', {
      id: uid(), productId: saved.id, date: new Date().toISOString(),
      change: difference, balance: saved.quantity,
      reason: purchase?.logExpense ? 'Purchase' : existing ? 'Correction' : 'Opening stock',
      note: '', ...(saved.demo ? { demo: true } : {}),
    });
  }
  if (purchase?.logExpense && num(purchase.amount) > 0) {
    createPurchaseExpense(tx, saved, purchase);
  }
  return saved;
}

export function createPurchaseExpense(tx, product, purchase) {
  let category = tx.all('expense_categories').find((c) => c.name.toLowerCase() === 'products/stock')
    || tx.get('expense_categories', 'expcat-1');
  if (!category) {
    category = tx.put('expense_categories', { id: uid(), name: 'Products/Stock' });
  }
  return tx.put('expenses', {
    id: uid(),
    date: purchase.date || today(),
    categoryId: category.id,
    amount: round(purchase.amount),
    description: `Purchased ${productName(product)}${purchase.quantity ? ` × ${purchase.quantity}` : ''}`,
    method: purchase.method || 'Card',
    receipt: purchase.receipt || '',
    recurring: false,
    productId: product.id,
    ...(product.demo ? { demo: true } : {}),
  });
}

export function deleteProduct(tx, id) {
  tx.delete('products', id);
  tx.deleteWhere('stock_movements', (m) => m.productId === id);
  // Keep historical formula descriptions, but detach deleted inventory items.
  tx.find('formula_items', (f) => f.productId === id).forEach((f) => {
    tx.put('formula_items', { ...f, productId: '' });
  });
}

// ---------- Service records ----------

function aggregateUsage(tx, items) {
  const usage = new Map();
  for (const item of items) {
    if (!item.productId) continue;
    const p = tx.get('products', item.productId);
    if (!p) continue;
    const amount = usageInUnits(p, item.amount, item.unit);
    usage.set(p.id, round((usage.get(p.id) || 0) + amount, 4));
  }
  return usage;
}

/**
 * Save a service record together with formulas, photos, inventory, and payments.
 * payload: { record, formulas: [{...formula, items: [...] }], usage: [...], photos: [...] }
 */
export function saveServiceRecord(tx, payload) {
  const input = payload.record;
  if (!input.clientId || !tx.get('clients', input.clientId)) throw new Error('Choose a client.');
  if (!input.date) throw new Error('Choose a date.');
  if (!input.categoryId) throw new Error('Choose a category.');
  if (!input.services?.length) throw new Error('Choose at least one service.');
  if (num(input.price) < 0 || num(input.discount) < 0 || num(input.tip) < 0) throw new Error('Amounts cannot be negative.');
  if (num(input.discount) > num(input.price)) throw new Error('The discount cannot exceed the price.');
  if (num(input.duration) <= 0) throw new Error('Enter a duration greater than zero.');
  if (!input.paymentMethod) throw new Error('Choose a payment method.');

  const id = input.id || uid();
  const existing = tx.get('service_records', id);
  const category = tx.get('categories', input.categoryId);
  const record = {
    ...input,
    id,
    categoryName: category?.name || input.categoryName || 'Other',
    kind: category?.kind || input.kind || 'other',
    price: round(input.price),
    discount: round(input.discount),
    tip: round(input.tip),
    duration: num(input.duration),
    details: input.details || {},
  };
  const demo = record.demo ? { demo: true } : {};
  const invoice = findInvoice(tx.data, { recordId: id, appointmentId: record.appointmentId });
  // An appointment that was invoiced first is paid through that invoice.
  if (invoice && !existing) record.paymentMethod = BILL_BY_INVOICE;

  if (record.appointmentId) {
    const duplicate = tx.all('service_records').find((r) => r.appointmentId === record.appointmentId && r.id !== id);
    if (duplicate) throw new Error('This appointment already has a service record.');
  }

  const formulas = [];
  const items = [];
  (payload.formulas || []).forEach((f, index) => {
    const { items: formulaItems = [], ...rest } = f;
    const formulaId = uid();
    formulas.push({ ...rest, id: formulaId, recordId: id, order: index, ...demo });
    formulaItems.forEach((item) => {
      items.push({ ...item, id: uid(), recordId: id, formulaId, ...demo });
    });
  });
  (payload.usage || []).forEach((item) => {
    items.push({ ...item, id: uid(), recordId: id, formulaId: '', role: 'product', ...demo });
  });
  for (const item of items) {
    if (num(item.amount) <= 0) throw new Error('Enter an amount greater than zero for every product used.');
    if (!item.productId && !item.brand?.trim() && !item.shade?.trim()) {
      throw new Error('Choose a product or enter a brand for every formula item.');
    }
  }

  // Apply only the net inventory difference when editing an existing record.
  const previousItems = existing ? tx.find('formula_items', (f) => f.recordId === id) : [];
  const before = aggregateUsage(tx, previousItems);
  const after = aggregateUsage(tx, items);
  const productIds = new Set([...before.keys(), ...after.keys()]);
  for (const productId of productIds) {
    const difference = round((after.get(productId) || 0) - (before.get(productId) || 0), 4);
    if (difference > 0) {
      adjustStock(tx, productId, -difference, 'Used', recordTitle(record), { recordId: id });
    } else if (difference < 0) {
      adjustStock(tx, productId, -difference, 'Returned', `Edited service: ${recordTitle(record)}`, { recordId: id });
    }
  }

  tx.put('service_records', record);
  tx.deleteWhere('color_formulas', (f) => f.recordId === id);
  tx.deleteWhere('formula_items', (f) => f.recordId === id);
  formulas.forEach((f) => tx.put('color_formulas', f));
  items.forEach((f) => tx.put('formula_items', f));

  const photos = payload.photos || [];
  const keepPhotoIds = new Set(photos.map((p) => p.id).filter(Boolean));
  tx.find('photos', (p) => p.recordId === id && !keepPhotoIds.has(p.id)).forEach((p) => tx.delete('photos', p.id));
  photos.forEach((p) => {
    tx.put('photos', { ...p, id: p.id || uid(), recordId: id, clientId: record.clientId, date: record.date, ...demo });
  });

  // If an existing record is detached from an appointment, reopen that appointment.
  if (existing?.appointmentId && existing.appointmentId !== record.appointmentId) {
    const old = tx.get('appointments', existing.appointmentId);
    if (old) tx.put('appointments', { ...old, status: 'Confirmed' });
    tx.find('payments', (p) => p.kind === 'deposit' && p.appointmentId === existing.appointmentId)
      .forEach((p) => tx.put('payments', { ...p, recordId: '' }));
  }

  let deposits = [];
  if (record.appointmentId) {
    const appointment = tx.get('appointments', record.appointmentId);
    if (appointment) tx.put('appointments', { ...appointment, status: 'Completed' });
    deposits = tx.find('payments', (p) => p.kind === 'deposit' && p.appointmentId === record.appointmentId);
  }
  // Retain deposits whose original appointment was deleted.
  const detached = tx.find('payments', (p) =>
    p.kind === 'deposit' && p.recordId === id && !p.appointmentId && !deposits.some((d) => d.id === p.id));
  deposits = [...deposits, ...detached];

  const depositTotal = sum(deposits, (p) => p.amount);
  const total = recordTotal(record);
  if (depositTotal > total) {
    throw new Error('The total is less than the deposit already paid. Update the appointment deposit or adjust the service price.');
  }
  deposits.forEach((p) => tx.put('payments', { ...p, recordId: id, clientId: record.clientId }));

  tx.deleteWhere('payments', (p) => p.kind === 'service' && p.recordId === id);
  if (invoice) {
    tx.put('invoices', { ...invoice, recordId: id, appointmentId: record.appointmentId || '' });
  }
  const billed = record.paymentMethod === BILL_BY_INVOICE;
  const invoicePaid = invoice ? sum(tx.find('payments', (p) => p.invoiceId === invoice.id), (p) => p.amount) : 0;
  const due = round(total - depositTotal - invoicePaid);
  if (!billed && (due > 0 || !invoicePaid)) {
    tx.put('payments', {
      id: `service-${id}`,
      date: record.date,
      amount: due,
      tip: record.tip,
      method: record.paymentMethod,
      kind: 'service',
      category: record.categoryName,
      description: recordTitle(record),
      clientId: record.clientId,
      recordId: id,
      appointmentId: record.appointmentId || '',
      ...demo,
    });
  }
  if (!invoice && (billed || (!existing && getSettings(tx.data).invoiceAutoCreate))) {
    saveInvoice(tx, { ...newInvoice(tx.data, { recordId: id }), status: 'issued', ...demo });
  }
  return record;
}

export function loadServiceRecord(data, id) {
  const record = findById(data.service_records, id);
  if (!record) return null;
  return {
    record: structuredClone(record),
    formulas: sorted(data.color_formulas.filter((f) => f.recordId === id)).map((f) => ({
      ...structuredClone(f),
      items: structuredClone(data.formula_items.filter((i) => i.formulaId === f.id)),
    })),
    usage: structuredClone(data.formula_items.filter((i) => i.recordId === id && !i.formulaId)),
    photos: structuredClone(data.photos.filter((p) => p.recordId === id)),
  };
}

export function deleteServiceRecord(tx, id, { restoreStock = true } = {}) {
  const record = tx.get('service_records', id);
  if (!record) return;
  if (restoreStock) {
    const usage = aggregateUsage(tx, tx.find('formula_items', (f) => f.recordId === id));
    for (const [productId, amount] of usage) {
      if (amount) adjustStock(tx, productId, amount, 'Returned', `Deleted service: ${recordTitle(record)}`, { recordId: id });
    }
  }
  tx.deleteWhere('color_formulas', (f) => f.recordId === id);
  tx.deleteWhere('formula_items', (f) => f.recordId === id);
  tx.deleteWhere('photos', (p) => p.recordId === id);
  tx.deleteWhere('payments', (p) => p.kind === 'service' && p.recordId === id);
  const invoice = findInvoice(tx.data, { recordId: id });
  if (invoice) tx.put('invoices', { ...invoice, recordId: '' });
  tx.find('payments', (p) => p.kind === 'deposit' && p.recordId === id).forEach((p) => {
    if (p.appointmentId && tx.get('appointments', p.appointmentId)) {
      tx.put('payments', { ...p, recordId: '' });
    } else if (invoice) {
      tx.put('payments', { ...p, recordId: '', invoiceId: invoice.id });
    } else {
      tx.delete('payments', p.id);
    }
  });
  if (record.appointmentId) {
    const a = tx.get('appointments', record.appointmentId);
    if (a) tx.put('appointments', { ...a, status: 'Confirmed' });
  }
  tx.delete('service_records', id);
}

export function deleteClient(tx, id) {
  // Consumed products remain consumed when a client profile is removed.
  tx.find('service_records', (r) => r.clientId === id).forEach((r) => {
    tx.deleteWhere('color_formulas', (f) => f.recordId === r.id);
    tx.deleteWhere('formula_items', (f) => f.recordId === r.id);
    tx.delete('service_records', r.id);
  });
  tx.find('appointments', (a) => a.clientId === id).forEach((a) => {
    tx.deleteWhere('appointment_services', (s) => s.appointmentId === a.id);
    tx.delete('appointments', a.id);
  });
  ['hair_profiles', 'patch_tests', 'photos', 'payments', 'invoices'].forEach((table) => {
    tx.deleteWhere(table, (item) => item.clientId === id);
  });
  tx.delete('clients', id);
}

// ---------- Recurring expenses ----------

export function generateRecurringExpenses(tx, asOf = today()) {
  let count = 0;
  const templates = tx.find('expenses', (e) => e.recurring && e.recurringActive !== false && !e.recurringParentId);
  for (const template of templates) {
    for (let i = 1; i <= 600; i++) {
      const date = addMonths(template.date, i);
      if (date > asOf) break;
      const id = `${template.id}-rec-${date}`;
      // Track generated occurrences so deleting one occurrence does not recreate it.
      const generated = tx.get('expenses', template.id)?.generated || [];
      if (generated.includes(date)) continue;
      if (!tx.get('expenses', id)) {
        tx.put('expenses', {
          ...template,
          id,
          date,
          recurring: false,
          recurringActive: false,
          recurringParentId: template.id,
          generated: [],
          receipt: '',
        });
        count++;
      }
      const current = tx.get('expenses', template.id);
      tx.put('expenses', { ...current, generated: [...(current.generated || []), date] });
    }
  }
  return count;
}

// ---------- Financial reporting ----------

export function distribute(lines, amount, tipAmount = 0) {
  if (!lines.length) return [];
  const weights = lines.map((l) => Math.max(0, num(l.price)));
  const weightTotal = weights.reduce((a, b) => a + b, 0);
  let allocated = 0;
  let allocatedTips = 0;
  return lines.map((line, i) => {
    const fraction = weightTotal > 0 ? weights[i] / weightTotal : 1 / lines.length;
    const last = i === lines.length - 1;
    const value = last ? round(amount - allocated) : round(amount * fraction);
    const tip = last ? round(tipAmount - allocatedTips) : round(tipAmount * fraction);
    allocated = round(allocated + value);
    allocatedTips = round(allocatedTips + tip);
    return { ...line, amount: value, tip };
  });
}

/** Allocate every payment to categories and services. Amounts exclude tips; tips are separate. */
export function paymentAllocations(data, payment) {
  const invoice = payment.invoiceId && findById(data.invoices, payment.invoiceId);
  if (invoice) return invoiceAllocations(invoice, payment);
  if (payment.kind === 'other') {
    return [{
      category: payment.category || 'Other income',
      service: payment.description || payment.category || 'Other income',
      amount: round(num(payment.amount) - num(payment.tip)),
      tip: num(payment.tip),
      other: true,
    }];
  }
  const record = (payment.recordId && findById(data.service_records, payment.recordId))
    || (payment.appointmentId && data.service_records.find((r) => r.appointmentId === payment.appointmentId));
  if (record) {
    const total = recordTotal(record);
    const tip = total > 0 ? round(num(payment.amount) * num(record.tip) / total) : 0;
    const revenue = round(num(payment.amount) - tip);
    const services = record.services?.length ? record.services : [{
      name: recordTitle(record), price: 1, categoryName: record.categoryName,
    }];
    return distribute(services.map((s) => ({
      category: s.categoryName || record.categoryName || 'Other',
      service: s.name,
      price: num(s.price),
    })), revenue, tip);
  }
  const appointment = payment.appointmentId && findById(data.appointments, payment.appointmentId);
  if (appointment) {
    const services = appointmentServices(data, appointment.id);
    if (services.length) {
      return distribute(services.map((s) => ({
        category: s.categoryName || 'Other', service: s.name, price: num(s.price),
      })), num(payment.amount), 0);
    }
  }
  return [{ category: payment.category || 'Other income', service: payment.description || 'Other income', amount: num(payment.amount), tip: 0 }];
}
