import { DEFAULT_MENU, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_SETTINGS, emptyData } from './constants.js';

// New accounts start with an editable service menu and no business records.
export function createSeed({ owner = {} } = {}) {
  const data = emptyData();
  data.settings.push({
    ...structuredClone(DEFAULT_SETTINGS),
    ownerName: owner.name || '',
    email: owner.email || '',
  });

  DEFAULT_MENU.forEach((cat, ci) => {
    data.categories.push({ id: cat.id, name: cat.name, kind: cat.kind, order: ci, hidden: false });
    cat.services.forEach(([name, price, duration, startingFrom = false], si) => {
      const id = `${cat.id}-${si + 1}`;
      data.services.push({
        id, categoryId: cat.id, name, price, startingFrom, duration,
        description: `${name} service, tailored to each client.`,
        active: true, hidden: false, order: si,
      });
      data.service_price_history.push({
        id: `price-${id}`, serviceId: id, serviceName: name,
        date: new Date().toISOString(), oldPrice: null, newPrice: price,
        oldStartingFrom: null, newStartingFrom: startingFrom, reason: 'Initial price',
      });
    });
  });

  DEFAULT_EXPENSE_CATEGORIES.forEach((name, i) => {
    data.expense_categories.push({ id: `expcat-${i + 1}`, name });
  });

  return data;
}
