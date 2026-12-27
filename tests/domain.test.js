import { beforeAll, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';

let store, domain, seed, backup, fixtures;

beforeAll(async () => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (k) => memory.has(k) ? memory.get(k) : null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
  globalThis.navigator ??= {};
  store = await import('../src/lib/store.js');
  domain = await import('../src/lib/domain.js');
  seed = await import('../src/lib/seed.js');
  backup = await import('../src/lib/backup.js');
  fixtures = await import('./fixtures.js');
});

const fresh = () => new store.Transaction(fixtures.createSeed());

describe('salon data operations', () => {
  it('creates default services with no business records', () => {
    const data = seed.createSeed();
    expect(data.categories).toHaveLength(6);
    expect(data.services).toHaveLength(36);
    for (const table of ['clients', 'appointments', 'service_records', 'products', 'payments', 'expenses']) {
      expect(data[table]).toEqual([]);
    }
  });

  it('prevents overlapping appointments', () => {
    const tx = fresh();
    const existing = tx.get('appointments', 'demo-appt-1');
    const services = [domain.serviceSnapshot(tx.data, 'cat-cut-1')];
    expect(() => domain.saveAppointment(tx, {
      clientId: 'demo-client-1', date: existing.date, time: existing.time,
      duration: 30, price: 40, deposit: 0, status: 'Booked',
    }, services, { allowOutsideHours: true })).toThrow(/conflict/i);
  });

  it('deducts, adjusts, and restores inventory for service records', () => {
    const tx = fresh();
    const p = tx.get('products', 'demo-p1');
    const initial = p.quantity;
    const service = domain.serviceSnapshot(tx.data, 'cat-chemical-1');
    const payload = {
      record: {
        clientId: 'demo-client-1', date: '2026-12-01', time: '10:00',
        categoryId: 'cat-chemical', services: [service],
        price: 75, discount: 5, tip: 10, paymentMethod: 'Cash', duration: 90,
      },
      formulas: [{
        name: 'Bowl 1',
        items: [{ productId: p.id, brand: p.brand, shade: p.shade, amount: 25, unit: 'g' }],
      }],
    };
    const record = domain.saveServiceRecord(tx, payload);
    expect(tx.get('products', p.id).quantity).toBeCloseTo(initial - 0.5);
    expect(tx.get('payments', `service-${record.id}`).amount).toBe(80);

    const loaded = domain.loadServiceRecord(tx.data, record.id);
    loaded.formulas[0].items[0].amount = 50;
    domain.saveServiceRecord(tx, loaded);
    expect(tx.get('products', p.id).quantity).toBeCloseTo(initial - 1);

    domain.deleteServiceRecord(tx, record.id);
    expect(tx.get('products', p.id).quantity).toBeCloseTo(initial);
    expect(tx.get('payments', `service-${record.id}`)).toBeUndefined();
  });

  it('does not double-count appointment deposits', () => {
    const tx = fresh();
    const a = tx.get('appointments', 'demo-appt-2');
    const services = domain.appointmentServices(tx.data, a.id);
    const record = domain.saveServiceRecord(tx, {
      record: {
        clientId: a.clientId, appointmentId: a.id, date: a.date, time: a.time,
        categoryId: services[0].categoryId, services,
        price: a.price, discount: 0, tip: 0, paymentMethod: 'Card', duration: a.duration,
      },
    });
    const payments = tx.find('payments', (p) => p.recordId === record.id || p.appointmentId === a.id);
    expect(payments.reduce((n, p) => n + p.amount, 0)).toBe(a.price);
    expect(tx.get('appointments', a.id).status).toBe('Completed');
  });

  it('records price history', () => {
    const tx = fresh();
    const s = tx.get('services', 'cat-cut-1');
    domain.saveService(tx, { ...s, price: 50 });
    const history = tx.find('service_price_history', (h) => h.serviceId === s.id);
    expect(history.at(-1).oldPrice).toBe(40);
    expect(history.at(-1).newPrice).toBe(50);
  });

  it('removes legacy sample data from existing accounts and preserves real records', async () => {
    const storage = await import('../src/lib/storage.js');
    const user = { id: 'legacy', name: 'Legacy', email: 'legacy@example.com', mode: 'local' };
    await storage.saveAccount(user);
    const data = fixtures.createSeed();
    data.clients.push({ id: 'real-client', name: 'Real Client', tags: [] });
    const key = store.userKey(user);
    await storage.saveWorkspace(key, { data, outbox: [], revision: 0 });
    storage.writeLocal('sane-session', user);
    await store.initialize();
    expect(store.getState().data.clients.map(c => c.id)).toEqual(['real-client']);
    expect(store.getState().data.payments).toHaveLength(0);
    expect(store.getState().data.products).toHaveLength(0);
    expect(store.getState().data.services).toHaveLength(36);
    await store.signOut();
  });

  it('filters legacy sample data when restoring backups', () => {
    const data = fixtures.createSeed();
    data.clients.push({ id: 'real-client', name: 'Real Client' });
    const restored = backup.parseBackup(JSON.stringify(backup.backupObject(data)), 'backup.json');
    expect(restored.clients.map(c => c.id)).toEqual(['real-client']);
    expect(restored.appointments).toHaveLength(0);
  });

  it('generates recurring expenses only once', () => {
    const tx = fresh();
    tx.put('expenses', {
      id: 'rent', date: '2026-01-31', amount: 100, categoryId: 'expcat-4',
      recurring: true, recurringActive: true,
    });
    domain.generateRecurringExpenses(tx, '2026-03-31');
    expect(tx.all('expenses').filter((e) => e.recurringParentId === 'rent').map((e) => e.date))
      .toEqual(['2026-02-28', '2026-03-31']);
    const id = 'rent-rec-2026-02-28';
    tx.delete('expenses', id);
    domain.generateRecurringExpenses(tx, '2026-03-31');
    expect(tx.get('expenses', id)).toBeUndefined();
  });

  it('validates backup data', () => {
    const data = seed.createSeed();
    expect(backup.parseBackup(JSON.stringify(backup.backupObject(data)), 'backup.json')).toEqual(data);
    expect(() => backup.parseBackup('{"hello":1}', 'bad.json')).toThrow();
  });

  it('persists local accounts and supports undo', async () => {
    await store.signUp({ name: 'Test Owner', email: 'owner@example.com', password: 'Password123', mode: 'local' });
    await store.transact((tx) => domain.saveClient(tx, { id: 'demo-client-1', name: 'Test Client' }));
    const result = await store.transact((tx) => domain.deleteClient(tx, 'demo-client-1'));
    expect(store.getState().data.clients.some((c) => c.id === 'demo-client-1')).toBe(false);
    await store.undoChanges(result.changes);
    expect(store.getState().data.clients.some((c) => c.id === 'demo-client-1')).toBe(true);
    await store.signOut();
    await expect(store.signIn({ email: 'owner@example.com', password: 'wrong', mode: 'local' })).rejects.toThrow();
    await store.signIn({ email: 'owner@example.com', password: 'Password123', mode: 'local' });
    expect(store.getState().user.email).toBe('owner@example.com');
  });
});

