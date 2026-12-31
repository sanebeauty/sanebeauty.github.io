import { beforeAll, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';

let store, domain, inv, reports, fixtures;
beforeAll(async () => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
  globalThis.navigator ??= {};
  store = await import('../src/lib/store.js');
  domain = await import('../src/lib/domain.js');
  inv = await import('../src/lib/invoices.js');
  reports = await import('../src/lib/reports.js');
  fixtures = await import('./fixtures.js');
});

const CLIENT = 'demo-client-1';
// Clients and menu only, so amounts are easy to follow.
const fresh = (settings = {}) => {
  const data = fixtures.createSeed();
  for (const t of ['appointments', 'appointment_services', 'service_records', 'payments', 'expenses']) data[t] = [];
  Object.assign(data.settings[0], settings);
  return new store.Transaction(data);
};
const income = (tx) => tx.all('payments').reduce((n, p) => n + p.amount, 0);
const cut = (tx) => domain.serviceSnapshot(tx.data, 'cat-cut-1'); // $40
const color = (tx) => domain.serviceSnapshot(tx.data, 'cat-chemical-1'); // $75
const summary = (tx, id, asOf) => inv.invoiceSummary(tx.data, tx.get('invoices', id), asOf);
const manual = (tx, extra = {}) => inv.saveInvoice(tx, {
  ...inv.newInvoice(tx.data, { clientId: CLIENT }), status: 'issued',
  items: [{ name: 'Cut', quantity: 1, price: 100, categoryName: 'Hair Cutting' }], ...extra,
});
const book = (tx, deposit = 0) => domain.saveAppointment(tx, {
  clientId: CLIENT, date: '2026-12-01', time: '10:00', duration: 60, price: 115, deposit, status: 'Booked',
}, [cut(tx), color(tx)], { allowOutsideHours: true });
const recordFor = (tx, a, extra = {}) => domain.saveServiceRecord(tx, {
  record: {
    clientId: CLIENT, appointmentId: a?.id || '', date: '2026-12-01', time: '10:00', categoryId: 'cat-cut',
    services: [cut(tx), color(tx)], price: 115, discount: 0, tip: 0, duration: 60, paymentMethod: 'Cash', ...extra,
  },
});

describe('invoices', () => {
  it('numbers invoices in sequence and never reuses a deleted number', () => {
    const tx = fresh();
    expect(manual(tx).number).toBe('SB-0001');
    const second = manual(tx);
    expect(second.number).toBe('SB-0002');
    inv.deleteInvoice(tx, second.id);
    expect(manual(tx).number).toBe('SB-0003');
  });

  it('calculates discounts, tax and tip', () => {
    const items = [{ quantity: 2, price: 40 }, { quantity: 1, price: 20 }];
    expect(inv.invoiceTotals({ items, discountType: 'percent', discount: 10, taxRate: 8.25, tip: 5 }))
      .toEqual({ subtotal: 100, discount: 10, tax: 7.43, tip: 5, total: 102.43 });
  });

  it('moves through every status as payments arrive', () => {
    const tx = fresh();
    const i = manual(tx, { status: 'draft', date: '2026-12-01', dueDate: '2026-12-10' });
    expect(summary(tx, i.id).status).toBe('Draft');
    inv.issueInvoice(tx, i.id);
    expect(summary(tx, i.id, '2026-12-10').status).toBe('Unpaid');
    inv.addInvoicePayment(tx, i.id, { amount: 30, method: 'Zelle', date: '2026-12-02' });
    expect(summary(tx, i.id, '2026-12-10')).toMatchObject({ status: 'Partially Paid', paid: 30, balance: 70 });
    expect(summary(tx, i.id, '2026-12-11').status).toBe('Overdue');
    expect(() => inv.addInvoicePayment(tx, i.id, { amount: 71, method: 'Cash', date: '2026-12-02' })).toThrow(/remaining balance/);
    inv.addInvoicePayment(tx, i.id, { amount: 70, method: 'Venmo', date: '2026-12-03' });
    expect(summary(tx, i.id, '2027-01-01').status).toBe('Paid');
    expect(() => inv.deleteInvoice(tx, i.id)).toThrow(/payments/);
    expect(() => inv.saveInvoice(tx, { ...tx.get('invoices', i.id), discount: 10 })).toThrow(/already paid/);
  });

  it('imports a paid visit, including its deposit, without adding income', () => {
    const tx = fresh({ taxRate: 8.25 });
    const a = book(tx, 20);
    const r = recordFor(tx, a, { price: 100, discount: 5, tip: 10 });
    expect(income(tx)).toBe(105);
    const i = inv.saveInvoice(tx, { ...inv.newInvoice(tx.data, { appointmentId: a.id }), status: 'issued' });
    expect(summary(tx, i.id)).toMatchObject({ total: 105, paid: 105, balance: 0, status: 'Paid' });
    expect(i.recordId).toBe(r.id);
    expect(income(tx)).toBe(105);
    expect(() => inv.saveInvoice(tx, inv.newInvoice(tx.data, { recordId: r.id }))).toThrow(/already has invoice/);
  });

  it('invoices an appointment first, then its record, without counting money twice', () => {
    const tx = fresh({ taxRate: 10 });
    const a = book(tx, 20);
    const i = inv.saveInvoice(tx, { ...inv.newInvoice(tx.data, { appointmentId: a.id }), status: 'issued' });
    expect(summary(tx, i.id)).toMatchObject({ total: 126.5, paid: 20, balance: 106.5 });
    inv.addInvoicePayment(tx, i.id, { amount: 50, method: 'Card', date: '2026-12-01' });
    const r = recordFor(tx, a);
    expect(r.paymentMethod).toBe('Invoice');
    expect(income(tx)).toBe(70);
    inv.addInvoicePayment(tx, i.id, { amount: 56.5, method: 'Cash', date: '2026-12-02' });
    expect(summary(tx, i.id).status).toBe('Paid');
    expect(income(tx)).toBe(126.5);
    expect(tx.all('invoices')).toHaveLength(1);
  });

  it('creates an unpaid invoice when a visit is billed by invoice', () => {
    const tx = fresh();
    const r = recordFor(tx, null, { paymentMethod: 'Invoice' });
    const i = inv.findInvoice(tx.data, { recordId: r.id });
    expect(summary(tx, i.id)).toMatchObject({ total: 115, paid: 0, status: 'Unpaid' });
    expect(income(tx)).toBe(0);
    // Changing the visit to a direct payment settles only what is still owed.
    inv.addInvoicePayment(tx, i.id, { amount: 15, method: 'Cash', date: '2026-12-01' });
    domain.saveServiceRecord(tx, { record: { ...tx.get('service_records', r.id), paymentMethod: 'Card' } });
    expect(income(tx)).toBe(115);
    expect(summary(tx, i.id).status).toBe('Paid');
  });

  it('creates invoices for completed visits when the setting is on', () => {
    const off = fresh();
    recordFor(off, null);
    expect(off.all('invoices')).toHaveLength(0);
    const on = fresh({ invoiceAutoCreate: true });
    const r = recordFor(on, null);
    domain.saveServiceRecord(on, { record: { ...r, notes: 'edited' } });
    expect(on.all('invoices')).toHaveLength(1);
    expect(summary(on, on.all('invoices')[0].id).status).toBe('Paid');
  });

  it('flags and refreshes an invoice after its visit changes', () => {
    const tx = fresh();
    const r = recordFor(tx, null, { paymentMethod: 'Invoice' });
    const { id } = inv.findInvoice(tx.data, { recordId: r.id });
    domain.saveServiceRecord(tx, { record: { ...r, tip: 12 } });
    expect(inv.invoiceOutdated(tx.data, tx.get('invoices', id))).toBe(true);
    inv.refreshInvoice(tx, id);
    expect(inv.invoiceOutdated(tx.data, tx.get('invoices', id))).toBe(false);
    expect(summary(tx, id).total).toBe(127);
  });

  it('keeps a deposit on the invoice when its appointment is deleted', () => {
    const tx = fresh();
    const a = book(tx, 20);
    const i = inv.saveInvoice(tx, { ...inv.newInvoice(tx.data, { appointmentId: a.id }), status: 'issued' });
    domain.deleteAppointment(tx, a.id);
    expect(summary(tx, i.id).paid).toBe(20);
  });

  it('deletes invoices with their client', () => {
    const tx = fresh();
    manual(tx);
    domain.deleteClient(tx, CLIENT);
    expect(tx.all('invoices')).toHaveLength(0);
  });

  it('splits invoice payments into services, tax and tip in reports', () => {
    const tx = fresh();
    const i = manual(tx, { taxRate: 10, taxLabel: 'Sales tax', tip: 10 });
    inv.addInvoicePayment(tx, i.id, { amount: 60, method: 'Card', date: '2026-12-01' });
    const report = reports.buildReport(tx.data);
    expect(report.income).toBe(60);
    expect(report.tips).toBe(5);
    expect(report.incomeByCategory.find((c) => c.name === 'Hair Cutting').amount).toBe(50);
    expect(report.incomeByCategory.find((c) => c.name === 'Sales tax collected').amount).toBe(5);
  });

  it('imports price differences exactly', () => {
    const tx = fresh();
    for (const price of [90, 115, 140]) {
      const r = recordFor(tx, null, { price, discount: 7 });
      expect(inv.invoiceTotals(inv.newInvoice(tx.data, { recordId: r.id })).total).toBe(price - 7);
    }
  });

  it('keeps other changes syncing when the cloud has no invoices table', () => {
    const batch = { id: 'x', changes: [{ table: 'payments', id: '1' }, { table: 'invoices', id: '2' }] };
    const { ready, waiting } = store.splitBatch(batch, 'invoices');
    expect(ready.changes.map((c) => c.table)).toEqual(['payments']);
    expect(waiting.changes.map((c) => c.table)).toEqual(['invoices']);
    expect(store.splitBatch(waiting, 'invoices')).toEqual({ ready: null, waiting });
  });

  it('opens data saved before invoices existed', async () => {
    const storage = await import('../src/lib/storage.js');
    const user = { id: 'old', name: 'Old', email: 'old@example.com', mode: 'local' };
    await storage.saveAccount(user);
    const data = fixtures.createSeed({ includeDemo: false });
    delete data.invoices;
    data.clients.push({ id: 'real', name: 'Real Client' });
    await storage.saveWorkspace(store.userKey(user), { data, outbox: [], revision: 42 });
    storage.writeLocal('sane-session', user);
    await store.initialize();
    expect(store.getState().data.invoices).toEqual([]);
    expect(store.getState().data.clients).toHaveLength(1);
    await store.transact((tx) => inv.saveInvoice(tx, {
      ...inv.newInvoice(tx.data, { clientId: 'real' }), items: [{ name: 'Cut', quantity: 1, price: 40 }],
    }));
    expect(store.getState().data.invoices[0].number).toBe('SB-0001');
    await store.signOut();
  });
});
