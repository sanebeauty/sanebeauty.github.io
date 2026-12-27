import { DEFAULT_MENU, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_SETTINGS, emptyData } from '../src/lib/constants.js';
import { addDays, addMonths, today, round, startOfMonth } from '../src/lib/utils.js';

// Default menu and settings are permanent; everything marked demo can be cleared together.
export function createSeed({ includeDemo = true, owner = {} } = {}) {
  const data = emptyData();
  const t = today();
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

  if (!includeDemo) return data;
  return addDemo(data);
}

export function addDemo(data) {
  const t = today();
  const d = (n) => addDays(t, n);
  const birthday = (offset, year) => `${year}${d(offset).slice(4)}`;

  const clients = [
    {
      id: 'demo-client-1', name: 'Amelia Hart', phone: '+1 512 555 0142', email: 'amelia.hart@example.com',
      birthday: birthday(1, 1992), address: '124 Rosewood Lane, Austin, TX', referral: 'Instagram',
      allergies: 'Sensitive to strong fragrances', skinType: 'Combination', medicalNotes: '',
      notes: 'Likes cool tones and soft, natural finishes.', tags: ['VIP', 'Regular'],
      hair: { level: 6, texture: 'Fine', density: 'Medium', porosity: 'Medium', scalp: 'Sensitive', grey: 15 },
    },
    {
      id: 'demo-client-2', name: 'Sofia Bennett', phone: '+1 512 555 0186', email: 'sofia.bennett@example.com',
      birthday: birthday(4, 1988), address: '', referral: 'Referral',
      allergies: 'PPD — use PPD-free products', skinType: 'Dry', medicalNotes: '',
      notes: 'Prefers warm caramel tones. Enjoys herbal tea during appointments.', tags: ['Regular'],
      hair: { level: 4, texture: 'Medium', density: 'High', porosity: 'High', scalp: 'Normal', grey: 30 },
    },
    {
      id: 'demo-client-3', name: 'Priya Nair', phone: '+1 512 555 0119', email: 'priya.nair@example.com',
      birthday: birthday(75, 1995), address: '', referral: 'Google',
      allergies: '', skinType: 'Normal', medicalNotes: '',
      notes: 'Prefers a natural eyebrow shape.', tags: ['New'],
      hair: { level: 2, texture: 'Coarse', density: 'High', porosity: 'Low', scalp: 'Normal', grey: 0 },
    },
    {
      id: 'demo-client-4', name: 'Grace Miller', phone: '+1 512 555 0163', email: 'grace.miller@example.com',
      birthday: birthday(140, 1979), address: '', referral: 'Friend or family',
      allergies: 'Latex', skinType: 'Sensitive', medicalNotes: 'Use nitrile gloves.',
      notes: 'Grey coverage every six weeks.', tags: ['Regular'],
      hair: { level: 7, texture: 'Medium', density: 'Low', porosity: 'Medium', scalp: 'Dry', grey: 65 },
    },
    {
      id: 'demo-client-5', name: 'Chloe Laurent', phone: '+1 512 555 0175', email: 'chloe.laurent@example.com',
      birthday: birthday(210, 1998), address: '', referral: 'Instagram',
      allergies: '', skinType: 'Oily', medicalNotes: '',
      notes: 'Bridal trial planned.', tags: ['New'],
      hair: { level: 5, texture: 'Fine', density: 'Medium', porosity: 'Low', scalp: 'Oily', grey: 0 },
    },
  ];

  clients.forEach(({ hair, ...c }, i) => {
    data.clients.push({
      ...c, photo: '', createdAt: d(i === 2 || i === 4 ? -2 : -180), demo: true,
      consents: i < 2 ? [{
        id: `demo-consent-${i}`, date: d(-30), type: 'Chemical services',
        note: 'Client confirmed allergy information and consented to chemical services.', signature: c.name,
      }] : [],
    });
    data.hair_profiles.push({ id: `hair-${c.id}`, clientId: c.id, ...hair, demo: true });
  });

  data.patch_tests.push(
    { id: 'demo-patch-1', clientId: 'demo-client-1', date: d(-32), product: "L'Oréal Majirel 6.1", result: 'Pass', notes: '', demo: true },
    { id: 'demo-patch-2', clientId: 'demo-client-2', date: d(-20), product: 'Redken Shades EQ 07NB', result: 'Pass', notes: '', demo: true },
    { id: 'demo-patch-3', clientId: 'demo-client-4', date: d(-90), product: 'Wella Koleston Perfect 7/1', result: 'Pass', notes: '', demo: true },
  );

  const products = [
    ['demo-p1', "L'Oréal", 'Majirel', 'Hair Color Tube', '6.1', 50, 'g', 4.5, 12.5, 2],
    ['demo-p2', 'Redken', 'Shades EQ', 'Toner', '07NB', 60, 'ml', 1, 13.75, 2],
    ['demo-p3', 'Wella', 'Blondor', 'Lightener/Bleach', '', 400, 'g', 2, 38, 1],
    ['demo-p4', "L'Oréal", 'Oxydant', 'Developer', '20 vol', 1000, 'ml', 1.5, 18, 1],
    ['demo-p5', 'Schwarzkopf', 'Igora Royal', 'Hair Color Tube', '7-1', 60, 'g', 0.5, 11, 2],
    ['demo-p6', 'Olaplex', 'No. 2', 'Treatment', '', 525, 'ml', 1, 85, 0.5],
    ['demo-p7', 'Dermalogica', 'Daily Microfoliant', 'Facial Product', '', 74, 'g', 3, 42, 1],
    ['demo-p8', 'MAC', 'Studio Fix', 'Makeup', 'NC25', 30, 'ml', 2, 32, 1],
    ['demo-p9', 'Salon Essentials', 'Cotton Thread', 'Threading Supplies', '', 1, 'unit', 8, 3, 3],
    ['demo-p10', 'Wella', 'Elements', 'Shampoo/Conditioner', '', 250, 'ml', 1, 16, 1],
  ];
  products.forEach(([id, brand, line, type, shade, size, unit, quantity, cost, minStock], i) => {
    data.products.push({
      id, brand, line, type, shade, size, unit, quantity, cost, minStock,
      supplier: i % 2 ? 'SalonCentric' : 'CosmoProf',
      purchaseDate: d(-45), expiryDate: i === 9 ? d(-5) : d(300 + i * 10),
      photo: '', demo: true,
    });
    data.stock_movements.push({
      id: `demo-move-${id}`, productId: id, date: `${d(-45)}T12:00:00.000Z`,
      change: quantity, balance: quantity, reason: 'Opening stock', note: 'Sample inventory', demo: true,
    });
  });

  const serviceSnapshot = (id) => {
    const s = data.services.find((x) => x.id === id);
    const c = data.categories.find((x) => x.id === s.categoryId);
    return {
      serviceId: s.id, name: s.name, price: s.price, duration: s.duration,
      categoryId: c.id, categoryName: c.name, kind: c.kind,
    };
  };

  const visits = [
    [1, 'demo-client-1', 'cat-chemical-1', 0, '09:00', 'Card', 15],
    [2, 'demo-client-2', 'cat-cut-3', -3, '11:00', 'Venmo', 10],
    [3, 'demo-client-1', 'cat-facial-3', -8, '13:00', 'Zelle', 10],
    [4, 'demo-client-3', 'cat-threading-1', -1, '14:00', 'Cash', 3],
    [5, 'demo-client-4', 'cat-chemical-2', -75, '10:00', 'Cash', 15],
    [6, 'demo-client-2', 'cat-chemical-3', -40, '10:00', 'Card', 20],
    [7, 'demo-client-1', 'cat-chemical-4', -100, '10:00', 'Cash App', 25],
    [8, 'demo-client-4', 'cat-treatment-1', -130, '15:00', 'Card', 5],
  ];

  // Keep a couple of visits in the current month even on the first day of a month.
  visits.forEach(([n, clientId, serviceId, offset, time, method, tip]) => {
    let date = d(offset);
    if (n === 2 && date < startOfMonth(t)) date = t;
    const s = serviceSnapshot(serviceId);
    const id = `demo-record-${n}`;
    const appointmentId = `demo-appt-past-${n}`;
    const discount = n === 3 ? 5 : 0;
    data.appointments.push({
      id: appointmentId, type: 'appointment', clientId, date, time,
      duration: s.duration, price: s.price, deposit: 0, depositMethod: 'Cash',
      notes: '', status: 'Completed', demo: true,
    });
    data.appointment_services.push({ id: `${appointmentId}-s1`, appointmentId, ...s, demo: true });

    let details = {};
    if (s.kind === 'chemical') {
      details = {
        serviceType: s.name.startsWith('Highlights') ? 'Highlights' : s.name,
        startLevel: 6, targetLevel: 7,
        resultNotes: 'Even color with a soft, natural finish.',
        nextTime: 'Maintain the same formula and check root growth in six weeks.',
      };
      const formulaId = `demo-formula-${n}`;
      data.color_formulas.push({
        id: formulaId, recordId: id, name: 'Bowl 1 — Roots', order: 0,
        developerBrand: "L'Oréal", developerVolume: '20 vol', mixingRatio: '1:1.5',
        lightener: s.name === 'Balayage' ? 'Wella Blondor' : '',
        processingTime: 35, heat: false,
        placement: s.name === 'Balayage' ? 'Freehand' : s.name.startsWith('Highlights') ? 'Foils' : 'Roots',
        foils: s.name.startsWith('Highlights') ? 20 : 0, demo: true,
      });
      data.formula_items.push(
        { id: `${formulaId}-1`, recordId: id, formulaId, role: 'color', productId: 'demo-p1', brand: "L'Oréal", shade: 'Majirel 6.1', amount: 30, unit: 'g', demo: true },
        { id: `${formulaId}-2`, recordId: id, formulaId, role: 'developer', productId: 'demo-p4', brand: "L'Oréal", shade: '20 vol', amount: 45, unit: 'ml', demo: true },
      );
      if (n === 6 || n === 7) {
        const second = `demo-formula-${n}-2`;
        data.color_formulas.push({
          id: second, recordId: id, name: 'Bowl 2 — Toner', order: 1,
          developerBrand: 'Redken', developerVolume: '10 vol', mixingRatio: '1:1',
          lightener: '', processingTime: 20, heat: false, placement: 'Lengths', foils: 0, demo: true,
        });
        data.formula_items.push({
          id: `${second}-1`, recordId: id, formulaId: second, role: 'color',
          productId: 'demo-p2', brand: 'Redken', shade: 'Shades EQ 07NB', amount: 30, unit: 'ml', demo: true,
        });
      }
    } else if (s.kind === 'cut') {
      details = { cutStyle: 'Long layers', lengthRemoved: '2 inches', guards: '', styling: 'Soft blow-dry', cutNotes: 'Face-framing layers.' };
    } else if (s.kind === 'facial') {
      details = { facialType: 'Hydrating', skinConcerns: 'Combination skin, dryness', facialProducts: 'Dermalogica Daily Microfoliant', reactions: 'None', recommendations: 'Use SPF daily.' };
    } else if (s.kind === 'threading') {
      details = { areas: ['Eyebrows'], shapeNotes: 'Natural, softly arched shape.' };
    } else if (s.kind === 'treatment') {
      details = { treatmentType: 'Deep Conditioning', treatmentBrand: 'Olaplex', treatmentTime: 20, aftercare: 'Wash with sulfate-free shampoo.' };
    }

    data.service_records.push({
      id, clientId, appointmentId, date, time,
      categoryId: s.categoryId, categoryName: s.categoryName, kind: s.kind,
      services: [s], price: s.price, discount, tip, paymentMethod: method,
      duration: s.duration, notes: 'Client was happy with the result.', details, demo: true,
    });
    data.payments.push({
      id: `service-${id}`, date, amount: round(s.price - discount + tip), tip,
      method, kind: 'service', category: s.categoryName,
      description: s.name, clientId, recordId: id, appointmentId, demo: true,
    });
  });

  // Reflect historical product usage in the sample stock ledger.
  for (const item of data.formula_items) {
    const p = data.products.find((x) => x.id === item.productId);
    const r = data.service_records.find((x) => x.id === item.recordId);
    if (!p || !r) continue;
    const used = round(item.amount / p.size, 4);
    // Increase opening stock so current quantities remain the intended demo values.
    const opening = data.stock_movements.find((m) => m.id === `demo-move-${p.id}`);
    opening.change = round(opening.change + used, 4);
    opening.balance = opening.change;
    data.stock_movements.push({
      id: `demo-use-${item.id}`, productId: p.id, date: `${r.date}T${r.time}:00`,
      change: -used, balance: 0, reason: 'Used', note: r.services.map((s) => s.name).join(', '),
      recordId: r.id, demo: true,
    });
  }
  for (const p of data.products) {
    let balance = 0;
    data.stock_movements
      .filter((m) => m.productId === p.id)
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .forEach((m) => {
        balance = round(balance + m.change, 4);
        m.balance = balance;
      });
  }
  // Sample usage may have occurred before the opening date; move opening entries earlier.
  data.stock_movements.filter((m) => m.reason === 'Opening stock').forEach((m) => {
    m.date = `${d(-180)}T12:00:00.000Z`;
  });
  for (const p of data.products) {
    let balance = 0;
    data.stock_movements.filter((m) => m.productId === p.id)
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .forEach((m) => { balance = round(balance + m.change, 4); m.balance = balance; });
  }

  const upcoming = [
    [1, 'demo-client-2', 'cat-treatment-3', 0, '12:00', 'Confirmed', 0],
    [2, 'demo-client-5', 'cat-makeup-2', 0, '15:00', 'Booked', 50],
    [3, 'demo-client-1', 'cat-cut-2', 1, '10:00', 'Confirmed', 0],
    [4, 'demo-client-3', 'cat-facial-2', 2, '13:00', 'Booked', 0],
    [5, 'demo-client-2', 'cat-chemical-1', 4, '11:00', 'Booked', 20],
  ];
  upcoming.forEach(([n, clientId, serviceId, offset, time, status, deposit]) => {
    const s = serviceSnapshot(serviceId);
    const id = `demo-appt-${n}`;
    data.appointments.push({
      id, type: 'appointment', clientId, date: d(offset), time,
      duration: s.duration, price: s.price, deposit, depositMethod: 'Zelle',
      depositDate: t, notes: '', status, demo: true,
    });
    data.appointment_services.push({ id: `${id}-s1`, appointmentId: id, ...s, demo: true });
    if (deposit) {
      data.payments.push({
        id: `deposit-${id}`, date: t, amount: deposit, tip: 0, method: 'Zelle',
        kind: 'deposit', category: s.categoryName, description: `Deposit — ${s.name}`,
        clientId, appointmentId: id, recordId: '', demo: true,
      });
    }
  });

  data.payments.push({
    id: 'demo-income-1', date: t, amount: 28, tip: 0, method: 'Cash', kind: 'other',
    category: 'Product sales', description: 'Retail hair mask', clientId: 'demo-client-1', demo: true,
  });

  const expenses = [
    [1, 0, 'expcat-1', 126.5, 'Professional color and care products', 'Card', false],
    [2, 0, 'expcat-4', 250, 'Home studio space', 'Zelle', true],
    [3, -2, 'expcat-3', 65, 'Electricity and water', 'Card', false],
    [4, -5, 'expcat-5', 30, 'Instagram promotion', 'Card', false],
    [5, -35, 'expcat-2', 85, 'Cutting scissors', 'Card', false],
    [6, -65, 'expcat-6', 120, 'Balayage workshop', 'Card', false],
    [7, -95, 'expcat-1', 110, 'Hair color restock', 'Card', false],
  ];
  expenses.forEach(([n, offset, categoryId, amount, description, method, recurring]) => {
    data.expenses.push({
      id: `demo-expense-${n}`, date: n <= 4 && d(offset) < startOfMonth(t) ? t : d(offset),
      categoryId, amount, description, method, receipt: '',
      recurring, recurringActive: recurring, demo: true,
    });
  });

  return data;
}

// Kept separate to make the seed module's date behavior easy to inspect in tests.
export const nextMonth = (date) => addMonths(date, 1);
