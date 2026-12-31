import { TABLES } from './constants.js';
import { uid } from './utils.js';

// Remove sample records created by earlier versions, preserving real data.
export function removeLegacyDemo(saved, cloud = false) {
  if (!saved) return saved;
  const data = { ...saved.data };
  const removed = new Map(TABLES.map((t) => [t, new Set()]));

  for (const table of TABLES) {
    for (const item of data[table] || []) {
      if (item.demo === true) removed.get(table).add(item.id);
    }
  }

  const has = (table, id) => Boolean(id && removed.get(table)?.has(id));
  const mark = (table, predicate) => {
    for (const item of data[table] || []) {
      if (predicate(item)) removed.get(table).add(item.id);
    }
  };

  for (const table of ['hair_profiles', 'patch_tests', 'appointments', 'service_records', 'photos', 'payments', 'invoices']) {
    mark(table, (x) => has('clients', x.clientId));
  }
  mark('appointment_services', (x) => has('appointments', x.appointmentId));
  for (const table of ['color_formulas', 'formula_items', 'photos', 'payments']) {
    mark(table, (x) => has('service_records', x.recordId));
  }
  mark('payments', (x) => has('appointments', x.appointmentId));
  mark('formula_items', (x) => has('color_formulas', x.formulaId));
  mark('stock_movements', (x) => has('products', x.productId));
  mark('expenses', (x) => has('expenses', x.recurringParentId));

  const changes = [];
  for (const table of TABLES) {
    data[table] = (data[table] || []).filter((item) => {
      if (!removed.get(table).has(item.id)) return true;
      changes.push({ table, id: item.id, value: null });
      return false;
    });
  }

  if (!changes.length) return saved;

  data.formula_items = data.formula_items.map((item) => {
    if (item.productId && has('products', item.productId)) {
      const value = { ...item, productId: '' };
      changes.push({ table: 'formula_items', id: item.id, value });
      return value;
    }
    return item;
  });

  const outbox = [...(saved.outbox || [])];
  if (cloud) outbox.push({ id: uid(), changes });
  return { ...saved, data, outbox };
}
