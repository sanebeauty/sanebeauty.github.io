import { beforeAll, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

// A cloud database that has not been updated with the invoices table yet.
const cloud = { ready: false, rows: [], operations: new Set() };
const rpc = async (name, args) => {
  if (name === 'sane_pull') {
    const rows = cloud.rows.slice(args.p_since);
    return { data: { rows, revision: cloud.rows.length, more: false } };
  }
  if (cloud.operations.has(args.p_operation)) return { data: 0 };
  if (!cloud.ready && args.p_changes.some((c) => c.table === 'invoices')) {
    return { error: { message: 'Unknown table: invoices' } };
  }
  args.p_changes.forEach((c) => cloud.rows.push({ table: c.table, id: c.id, data: c.value, deleted: c.value == null }));
  cloud.operations.add(args.p_operation);
  return { data: cloud.rows.length };
};
vi.mock('../src/lib/access.js', () => ({ isAllowed: async () => true, assertAllowed: async () => {} }));
vi.mock('../src/lib/cloud.js', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { getCloudConfig: () => ({ url: 'x' }), getSupabase: () => ({ rpc, channel: () => channel, removeChannel() {} }) };
});

let store, inv, domain, storage;
beforeAll(async () => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k),
  };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  store = await import('../src/lib/store.js');
  inv = await import('../src/lib/invoices.js');
  domain = await import('../src/lib/domain.js');
  storage = await import('../src/lib/storage.js');
});
const tables = () => cloud.rows.map((r) => r.table);

it('holds back only invoices until the cloud database is updated, then sends them', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const user = { id: 'c', name: 'Owner', email: 'o@example.com', mode: 'cloud', project: 'x' };
  storage.writeLocal('sane-session', user);
  await store.initialize();
  await store.syncNow();
  expect(store.getState().syncStatus).toBe('synced');

  await store.transact((tx) => {
    domain.saveClient(tx, { id: 'c1', name: 'Real Client' });
    const invoice = inv.saveInvoice(tx, { ...inv.newInvoice(tx.data, { clientId: 'c1' }), items: [{ name: 'Cut', quantity: 1, price: 40 }] });
    inv.addInvoicePayment(tx, invoice.id, { amount: 10, method: 'Cash', date: '2026-12-01' });
  });
  await store.transact((tx) => domain.saveClient(tx, { id: 'c2', name: 'Second Client' }));
  await store.syncNow();
  expect(tables()).toContain('payments');
  expect(cloud.rows.some((r) => r.id === 'c2')).toBe(true);
  expect(tables()).not.toContain('invoices');
  expect(store.getState()).toMatchObject({ syncStatus: 'error', pending: 1 });
  expect(store.getState().data.invoices).toHaveLength(1);

  cloud.ready = true;
  await store.syncNow();
  expect(tables()).toContain('invoices');
  expect(store.getState()).toMatchObject({ syncStatus: 'synced', pending: 0 });

  // A device whose older app version skipped the synced invoice gets it after updating.
  const key = store.userKey(user);
  const saved = await storage.loadWorkspace(key);
  delete saved.data.invoices;
  await store.signOut();
  await storage.saveWorkspace(key, saved);
  storage.writeLocal('sane-session', user);
  await store.initialize();
  await store.syncNow();
  expect(store.getState().data.invoices).toHaveLength(1);
  await store.signOut();
});
