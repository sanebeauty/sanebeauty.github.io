import {
  appointmentServices, distribute, findById, recordTitle, recordTotal,
} from './domain.js';
import { getSettings } from './store.js';
import { addDays, num, round, sum, today, uid } from './utils.js';

/*
 * Invoices.
 * An invoice never stores how much has been paid. Payments stay the single source
 * of truth for income, and an invoice reads the ones linked to it:
 *   - payments recorded on the invoice (payment.invoiceId)
 *   - deposits and service payments of its appointment or service record
 */

// Payment method of a service record whose payment is collected through its invoice.
export const BILL_BY_INVOICE = 'Invoice';
export const INVOICE_STATUSES = ['Draft', 'Unpaid', 'Partially Paid', 'Paid', 'Overdue'];

export const formatInvoiceNumber = (n) => `SB-${String(n).padStart(4, '0')}`;
const numberValue = (number) => Number(/^SB-(\d+)$/.exec(number || '')?.[1] || 0);

export const lineTotal = (item) => round(num(item.quantity) * num(item.price));

export function invoiceTotals(invoice) {
  const subtotal = sum(invoice.items || [], lineTotal);
  const discount = invoice.discountType === 'percent'
    ? round((subtotal * num(invoice.discount)) / 100)
    : round(invoice.discount);
  const tax = round(((subtotal - discount) * num(invoice.taxRate)) / 100);
  const tip = round(invoice.tip);
  return { subtotal, discount, tax, tip, total: round(subtotal - discount + tax + tip) };
}

export const invoiceTitle = (invoice) => (invoice.items || []).map((i) => i.name).join(', ') || 'Invoice';

export function invoicePayments(data, invoice) {
  return data.payments
    .filter((p) => p.invoiceId === invoice.id
      || (invoice.recordId && p.recordId === invoice.recordId)
      || (invoice.appointmentId && p.appointmentId === invoice.appointmentId))
    .filter((p) => num(p.amount) !== 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export function invoiceSummary(data, invoice, asOf = today()) {
  const totals = invoiceTotals(invoice);
  const payments = invoicePayments(data, invoice);
  const paid = sum(payments, (p) => p.amount);
  const balance = Math.max(0, round(totals.total - paid));
  let status = 'Unpaid';
  if (invoice.status === 'draft') status = 'Draft';
  else if (balance === 0) status = 'Paid';
  else if (invoice.dueDate && invoice.dueDate < asOf) status = 'Overdue';
  else if (paid > 0) status = 'Partially Paid';
  return { ...totals, payments, paid, balance, overpaid: Math.max(0, round(paid - totals.total)), status };
}

export function findInvoice(data, { recordId, appointmentId }) {
  return (data.invoices || []).find((i) =>
    (recordId && i.recordId === recordId) || (appointmentId && i.appointmentId === appointmentId));
}

export function sortInvoicesDesc(list) {
  return [...list].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) || numberValue(b.number) - numberValue(a.number));
}

// Two devices working offline can hand out the same number before they sync.
export const hasDuplicateNumber = (data, invoice) =>
  data.invoices.some((i) => i.id !== invoice.id && i.number === invoice.number);

function importLines(services, price, discount) {
  const items = services.map((s) => ({
    id: uid(), serviceId: s.serviceId || '', name: s.name, description: '',
    categoryName: s.categoryName || 'Other', quantity: 1, price: num(s.price),
  }));
  // The price charged can differ from the menu prices of the selected services.
  const difference = round(num(price) - sum(items, lineTotal));
  if (difference && items.length === 1) items[0].price = round(price);
  else if (difference > 0) {
    items.push({
      id: uid(), serviceId: '', name: 'Price adjustment', description: '',
      categoryName: services[0]?.categoryName || 'Other', quantity: 1, price: difference,
    });
  } else if (difference < 0) return { items, discount: round(num(discount) - difference) };
  return { items, discount: round(discount) };
}

/** Values for a new invoice, imported from a completed visit or appointment when given. */
export function newInvoice(data, { clientId = '', recordId = '', appointmentId = '' } = {}) {
  const settings = getSettings(data);
  const date = today();
  const base = {
    clientId, recordId: '', appointmentId: '', date,
    dueDate: addDays(date, Math.max(0, Math.round(num(settings.invoiceDueDays)))),
    status: 'draft', items: [], discountType: 'amount', discount: 0,
    taxRate: num(settings.taxRate), taxLabel: settings.taxLabel || 'Tax',
    tip: 0, notes: settings.invoiceNotes || '',
  };
  const record = (recordId && findById(data.service_records, recordId))
    || (appointmentId && data.service_records.find((r) => r.appointmentId === appointmentId));
  if (record) {
    const services = record.services?.length ? record.services : [{
      name: recordTitle(record), price: record.price, categoryName: record.categoryName,
    }];
    return {
      ...base,
      clientId: record.clientId, recordId: record.id, appointmentId: record.appointmentId || '',
      ...importLines(services, record.price, record.discount),
      tip: num(record.tip),
      // A visit that was already paid in full must not gain a tax balance afterward.
      taxRate: record.paymentMethod === BILL_BY_INVOICE ? base.taxRate : 0,
    };
  }
  const appointment = appointmentId && findById(data.appointments, appointmentId);
  if (appointment && appointment.type !== 'block') {
    return {
      ...base,
      clientId: appointment.clientId, appointmentId: appointment.id,
      ...importLines(appointmentServices(data, appointment.id), appointment.price, 0),
    };
  }
  return base;
}

/** Visits and appointments of a client that do not have an invoice yet, newest first. */
export function uninvoicedVisits(data, clientId) {
  if (!clientId) return [];
  const records = data.service_records
    .filter((r) => r.clientId === clientId && !findInvoice(data, { recordId: r.id, appointmentId: r.appointmentId }))
    .map((r) => ({ key: `record:${r.id}`, recordId: r.id, date: r.date, title: recordTitle(r), amount: recordTotal(r) }));
  const recorded = new Set(data.service_records.map((r) => r.appointmentId).filter(Boolean));
  const appointments = data.appointments
    .filter((a) => a.clientId === clientId && a.type !== 'block' && !recorded.has(a.id)
      && !['Cancelled', 'No-Show'].includes(a.status) && !findInvoice(data, { appointmentId: a.id }))
    .map((a) => ({
      key: `appointment:${a.id}`, appointmentId: a.id, date: a.date, amount: num(a.price),
      title: appointmentServices(data, a.id).map((s) => s.name).join(', ') || 'Appointment',
    }));
  return [...records, ...appointments].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function takeNumber(tx) {
  const settings = tx.get('settings', 'settings');
  // The saved counter keeps numbers of deleted invoices from being used again.
  const next = Math.max(num(settings?.invoiceCounter), ...tx.all('invoices').map((i) => numberValue(i.number))) + 1;
  if (settings) tx.put('settings', { ...settings, invoiceCounter: next });
  return formatInvoiceNumber(next);
}

export function saveInvoice(tx, input) {
  const existing = input.id ? tx.get('invoices', input.id) : null;
  if (input.id && !existing) throw new Error('This invoice no longer exists.');
  if (!input.clientId || !tx.get('clients', input.clientId)) throw new Error('Choose a client.');
  if (!input.date) throw new Error('Choose an invoice date.');
  if (input.dueDate && input.dueDate < input.date) throw new Error('The due date cannot be before the invoice date.');
  if (!input.items?.length) throw new Error('Add at least one service.');
  for (const item of input.items) {
    if (!item.name?.trim()) throw new Error('Enter a name for every line.');
    if (!(Number(item.quantity) > 0)) throw new Error(`Enter a quantity greater than zero for ${item.name}.`);
    if (item.price === '' || !(Number(item.price) >= 0)) throw new Error(`Enter a valid price for ${item.name}.`);
  }
  if (num(input.discount) < 0 || num(input.tip) < 0) throw new Error('Amounts cannot be negative.');
  if (num(input.taxRate) < 0 || num(input.taxRate) > 100) throw new Error('Enter a tax rate between 0 and 100.');
  const duplicate = findInvoice(tx.data, input);
  if (duplicate && duplicate.id !== input.id) throw new Error(`This visit already has invoice ${duplicate.number}.`);

  const invoice = {
    ...(existing || {}), ...input,
    id: input.id || uid(),
    status: input.status === 'draft' ? 'draft' : 'issued',
    items: input.items.map((i) => ({
      ...i, id: i.id || uid(), name: i.name.trim(), quantity: num(i.quantity), price: round(i.price),
    })),
    discountType: input.discountType === 'percent' ? 'percent' : 'amount',
    discount: round(input.discount),
    taxRate: round(input.taxRate, 4),
    tip: round(input.tip),
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  const { total, subtotal, discount } = invoiceTotals(invoice);
  if (discount > subtotal) throw new Error('The discount cannot exceed the subtotal.');
  const linked = invoicePayments(tx.data, invoice);
  const lowered = !existing || total < invoiceTotals(existing).total;
  if (lowered && sum(linked, (p) => p.amount) > total) {
    throw new Error('The invoice total cannot be less than the amount already paid.');
  }
  if (existing && existing.clientId !== invoice.clientId && linked.length) {
    throw new Error('The client cannot be changed after a payment has been recorded.');
  }
  invoice.number = existing?.number || takeNumber(tx);
  return tx.put('invoices', invoice);
}

export function issueInvoice(tx, id) {
  return tx.update('invoices', id, { status: 'issued' });
}

export function renumberInvoice(tx, id) {
  return tx.update('invoices', id, { number: takeNumber(tx) });
}

/** Replace the lines of an invoice with the current contents of its service record. */
export function refreshInvoice(tx, id) {
  const invoice = tx.get('invoices', id);
  if (!invoice?.recordId) throw new Error('This invoice is not linked to a service record.');
  const { items, discount, tip } = newInvoice(tx.data, { recordId: invoice.recordId });
  return saveInvoice(tx, { ...invoice, items, discount, discountType: 'amount', tip });
}

export function invoiceOutdated(data, invoice) {
  const record = invoice.recordId && findById(data.service_records, invoice.recordId);
  if (!record) return false;
  const { subtotal, discount, tip } = invoiceTotals(invoice);
  return round(subtotal - discount + tip) !== recordTotal(record);
}

export function addInvoicePayment(tx, invoiceId, { amount, method, date, notes = '' }) {
  const invoice = tx.get('invoices', invoiceId);
  if (!invoice) throw new Error('This invoice no longer exists.');
  if (!date) throw new Error('Choose a payment date.');
  if (!method) throw new Error('Choose a payment method.');
  const value = round(amount);
  if (value <= 0) throw new Error('Enter an amount greater than zero.');
  const { balance } = invoiceSummary(tx.data, invoice);
  if (value > balance) throw new Error(`The payment is more than the remaining balance of ${balance.toFixed(2)}.`);
  if (invoice.status === 'draft') issueInvoice(tx, invoiceId);
  return tx.put('payments', {
    id: uid(), kind: 'invoice', invoiceId, clientId: invoice.clientId,
    date, amount: value, tip: 0, method, notes: notes.trim(),
    category: 'Invoice', description: `Invoice ${invoice.number} — ${invoiceTitle(invoice)}`,
  });
}

export function deleteInvoice(tx, id) {
  if (tx.find('payments', (p) => p.invoiceId === id).length) {
    throw new Error('This invoice has payments recorded on it. Delete those payments first.');
  }
  tx.delete('invoices', id);
}

/** Split an invoice payment between its services, tax and tip for reports. */
export function invoiceAllocations(invoice, payment) {
  const { total, tax, tip } = invoiceTotals(invoice);
  const amount = num(payment.amount);
  const tipShare = total > 0 ? round((amount * tip) / total) : 0;
  const taxShare = total > 0 ? round((amount * tax) / total) : 0;
  const lines = distribute(invoice.items.map((i) => ({
    category: i.categoryName || 'Other', service: i.name, price: lineTotal(i),
  })), round(amount - tipShare - taxShare), tipShare);
  if (taxShare) {
    const label = invoice.taxLabel || 'Tax';
    lines.push({ category: `${label} collected`, service: label, amount: taxShare, tip: 0, other: true });
  }
  return lines;
}
