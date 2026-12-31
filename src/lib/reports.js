import { DAYS } from './constants.js';
import { findById, paymentAllocations } from './domain.js';
import {
  csvEscape, downloadBlob, downloadText, formatDate, formatMoney, formatTime,
  num, round, sum, timeFromMinutes, toDate, today,
} from './utils.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const expenseCategoryName = (data, id) =>
  findById(data.expense_categories, id)?.name || 'Uncategorized';

export function allocationsFor(data, payment) {
  const lines = paymentAllocations(data, payment);
  if (lines.length) return lines;
  return [{
    category: payment.category || 'Other income',
    service: payment.description || 'Other income',
    amount: round(num(payment.amount) - num(payment.tip)),
    tip: num(payment.tip),
    other: payment.kind === 'other',
  }];
}

export function paymentBreakdown(data, payment) {
  const lines = allocationsFor(data, payment);
  return { amount: sum(lines, (l) => l.amount), tip: sum(lines, (l) => l.tip) };
}

function add(map, key, initial, values) {
  if (!map.has(key)) map.set(key, { key, ...initial });
  const item = map.get(key);
  for (const [k, v] of Object.entries(values)) item[k] = round(num(item[k]) + num(v));
  return item;
}

const byAmount = (a, b) => b.amount - a.amount || String(a.name).localeCompare(String(b.name));
const chronological = (a, b) => String(a.date || '').localeCompare(String(b.date || ''));

export function monthlyComparison(data, year) {
  return MONTHS.map((name, i) => {
    const prefix = `${year}-${String(i + 1).padStart(2, '0')}`;
    const payments = data.payments.filter((p) => String(p.date || '').startsWith(prefix));
    const expenses = data.expenses.filter((e) => String(e.date || '').startsWith(prefix));
    const income = sum(payments, (p) => p.amount);
    const expense = sum(expenses, (e) => e.amount);
    const tips = sum(payments, (p) => paymentBreakdown(data, p).tip);
    return {
      month: prefix, name, income, expenses: expense,
      profit: round(income - expense), tips,
    };
  });
}

export function buildReport(data, start = '', end = '') {
  const within = (x) => {
    const d = String(x.date || '').slice(0, 10);
    return Boolean(d) && (!start || d >= start) && (!end || d <= end);
  };
  const payments = data.payments.filter(within).sort(chronological);
  const expenses = data.expenses.filter(within).sort(chronological);
  const records = data.service_records.filter(within);

  const categories = new Map();
  const services = new Map();
  const expenseCats = new Map();
  const methods = new Map();
  const clients = new Map();

  const clientEntry = (id) => {
    if (!clients.has(id)) {
      clients.set(id, {
        key: id, id,
        name: findById(data.clients, id)?.name || 'Unknown client',
        amount: 0, visits: 0,
      });
    }
    return clients.get(id);
  };

  let tips = 0;
  let revenue = 0;
  const incomeRows = payments.map((p) => {
    const lines = allocationsFor(data, p);
    const tip = sum(lines, (l) => l.tip);
    const amount = sum(lines, (l) => l.amount);
    tips += tip;
    revenue += amount;

    for (const line of lines) {
      const category = line.category || 'Other';
      add(categories, category, { name: category }, { amount: line.amount, tip: line.tip });
      if (!line.other && p.kind !== 'other') {
        const service = line.service || 'Service';
        add(services, JSON.stringify([category, service]), { name: service, category }, {
          amount: line.amount, tip: line.tip,
        });
      }
    }
    add(methods, p.method || 'Other', { name: p.method || 'Other' }, {
      amount: p.amount, count: 1, expenses: 0,
    });
    if (p.clientId) {
      const c = clientEntry(p.clientId);
      c.amount = round(c.amount + num(p.amount));
    }
    return {
      id: p.id,
      date: p.date,
      kind: p.kind === 'service' ? 'Service' : p.kind === 'deposit' ? 'Deposit' : p.kind === 'invoice' ? 'Invoice payment' : 'Other income',
      description: p.description || '',
      client: p.clientId ? (findById(data.clients, p.clientId)?.name || 'Unknown client') : '',
      category: [...new Set(lines.map((l) => l.category))].join('; '),
      method: p.method || 'Other',
      revenue: amount,
      tip,
      total: round(p.amount),
    };
  });

  const weekdays = DAYS.map((name, i) => ({ key: String(i), name, count: 0, amount: 0 }));
  const hours = new Map();
  const served = new Set();

  for (const r of records) {
    if (r.clientId) {
      served.add(r.clientId);
      clientEntry(r.clientId).visits += 1;
    }
    for (const s of r.services || []) {
      const category = s.categoryName || r.categoryName || 'Other';
      const name = s.name || 'Service';
      add(services, JSON.stringify([category, name]), { name, category }, { count: 1 });
    }
    const day = toDate(String(r.date).slice(0, 10)).getDay();
    if (weekdays[day]) {
      weekdays[day].count += 1;
      weekdays[day].amount = round(weekdays[day].amount + num(r.price) - num(r.discount));
    }
    if (r.time) {
      const hour = Number(String(r.time).split(':')[0]);
      if (Number.isInteger(hour) && hour >= 0 && hour < 24) {
        add(hours, String(hour), { hour, name: timeFromMinutes(hour * 60) }, { count: 1 });
      }
    }
  }

  const firstVisit = new Map();
  for (const r of data.service_records) {
    if (!r.clientId || !r.date) continue;
    const d = String(r.date).slice(0, 10);
    if (!firstVisit.has(r.clientId) || d < firstVisit.get(r.clientId)) firstVisit.set(r.clientId, d);
  }
  let newClients = 0;
  for (const id of served) {
    if (!start || firstVisit.get(id) >= start) newClients += 1;
  }

  const expenseRows = expenses.map((e) => {
    const category = expenseCategoryName(data, e.categoryId);
    add(expenseCats, e.categoryId || 'uncategorized', { name: category }, { amount: e.amount, count: 1 });
    add(methods, e.method || 'Other', { name: e.method || 'Other' }, { expenses: e.amount });
    return {
      id: e.id, date: e.date, category,
      description: e.description || '',
      method: e.method || 'Other',
      amount: round(e.amount),
      receipt: e.receipt ? 'Attached' : '',
      recurring: e.recurring || e.recurringParentId ? 'Yes' : '',
    };
  });

  const income = sum(payments, (p) => p.amount);
  const totalExpenses = sum(expenses, (e) => e.amount);
  const profit = round(income - totalExpenses);
  const serviceList = [...services.values()].map((s) => ({
    ...s, count: num(s.count), amount: round(s.amount), tip: round(s.tip),
  })).sort(byAmount);

  const year = Number((end || start || today()).slice(0, 4));
  const busiestDays = [...weekdays].sort((a, b) => b.count - a.count);
  const hourList = [...hours.values()].sort((a, b) => a.hour - b.hour);

  return {
    start, end, year,
    income,
    revenue: round(revenue),
    tips: round(tips),
    expenses: totalExpenses,
    profit,
    discounts: sum(records, (r) => r.discount),
    clientsServed: served.size,
    newClients,
    returningClients: served.size - newClients,
    visits: records.length,
    averageTicket: records.length
      ? round(sum(records, (r) => num(r.price) - num(r.discount)) / records.length)
      : 0,
    incomeByCategory: [...categories.values()].map((c) => ({ ...c, tip: round(c.tip) })).sort(byAmount),
    incomeByService: serviceList,
    bestSelling: serviceList.filter((s) => s.count > 0)
      .sort((a, b) => b.count - a.count || b.amount - a.amount),
    expensesByCategory: [...expenseCats.values()].sort(byAmount),
    paymentMethods: [...methods.values()].map((m) => ({
      ...m, amount: round(m.amount), expenses: round(m.expenses), count: num(m.count),
    })).sort(byAmount),
    topClients: [...clients.values()].filter((c) => c.amount > 0).sort(byAmount),
    weekdays,
    busiestDay: records.length ? busiestDays[0] : null,
    hours: hourList,
    busiestHour: hourList.length ? [...hourList].sort((a, b) => b.count - a.count)[0] : null,
    monthly: monthlyComparison(data, year),
    incomeRows,
    expenseRows,
  };
}

export function reportSections(report, settings = {}) {
  const currency = settings.currency || 'USD';
  const period = report.start || report.end
    ? `${report.start ? formatDate(report.start, settings) : 'Beginning'} – ${report.end ? formatDate(report.end, settings) : 'Present'}`
    : 'All time';

  return [
    {
      name: 'Summary',
      columns: ['Item', 'Value'],
      rows: [
        ['Business', settings.businessName || 'Sané Beauty'],
        ...(settings.ownerName ? [['Owner', settings.ownerName]] : []),
        ...(settings.taxId ? [['Tax ID', settings.taxId]] : []),
        ['Period', period],
        ['Currency', currency],
        ['Total income (including tips)', report.income],
        ['Income excluding tips', report.revenue],
        ['Tips', report.tips],
        ['Total expenses', report.expenses],
        [report.profit < 0 ? 'Net loss' : 'Net profit', report.profit],
        ['Discounts on services in period', report.discounts],
        ['Clients served', report.clientsServed],
        ['New clients', report.newClients],
        ['Returning clients', report.returningClients],
        ['Completed visits', report.visits],
        ['Average ticket (excluding tips)', report.averageTicket],
      ],
    },
    {
      name: 'Income transactions',
      columns: ['Date', 'Type', 'Description', 'Client', 'Category', 'Payment method', 'Income excluding tips', 'Tips', 'Total received', 'Transaction ID'],
      rows: report.incomeRows.map((r) => [r.date, r.kind, r.description, r.client, r.category, r.method, r.revenue, r.tip, r.total, r.id]),
      pdf: [0, 2, 3, 5, 6, 7, 8],
      pdfWeights: [1.1, 2, 1.5, 1, 1.1, 0.8, 1.1],
    },
    {
      name: 'Expense transactions',
      columns: ['Date', 'Category', 'Description', 'Payment method', 'Amount', 'Receipt', 'Recurring', 'Transaction ID'],
      rows: report.expenseRows.map((r) => [r.date, r.category, r.description, r.method, r.amount, r.receipt, r.recurring, r.id]),
      pdf: [0, 1, 2, 3, 4],
      pdfWeights: [1.1, 1.6, 2.5, 1.1, 1],
    },
    {
      name: 'Income by category',
      columns: ['Category', 'Income excluding tips', 'Tips', 'Total received'],
      rows: report.incomeByCategory.map((r) => [r.name, r.amount, r.tip, round(r.amount + r.tip)]),
    },
    {
      name: 'Income by service',
      columns: ['Service', 'Category', 'Services performed', 'Income excluding tips', 'Tips'],
      rows: report.incomeByService.map((r) => [r.name, r.category, r.count, r.amount, r.tip]),
    },
    {
      name: 'Expenses by category',
      columns: ['Category', 'Transactions', 'Amount'],
      rows: report.expensesByCategory.map((r) => [r.name, r.count, r.amount]),
    },
    {
      name: 'Payment methods',
      columns: ['Payment method', 'Income transactions', 'Total received', 'Expenses'],
      rows: report.paymentMethods.map((r) => [r.name, r.count, r.amount, r.expenses]),
    },
    {
      name: `Monthly ${report.year}`,
      columns: ['Month', 'Total income', 'Tips', 'Total expenses', 'Net profit or loss'],
      rows: report.monthly.map((r) => [r.month, r.income, r.tips, r.expenses, r.profit]),
    },
    {
      name: 'Best-selling services',
      columns: ['Service', 'Category', 'Services performed', 'Income excluding tips'],
      rows: report.bestSelling.map((r) => [r.name, r.category, r.count, r.amount]),
    },
    {
      name: 'Top clients',
      columns: ['Client', 'Visits', 'Total received'],
      rows: report.topClients.map((r) => [r.name, r.visits, r.amount]),
    },
    {
      name: 'Busiest days and times',
      columns: ['Day or time', 'Completed visits'],
      rows: [
        ...report.weekdays.map((r) => [r.name, r.count]),
        ...report.hours.map((r) => [formatTime(r.name, settings), r.count]),
      ],
    },
  ];
}

function filename(report, extension) {
  const range = report.start || report.end
    ? `${report.start || 'start'}_to_${report.end || 'present'}`
    : 'all-time';
  return `Sane-Beauty-report-${range}.${extension}`;
}

export function exportCSV(report, settings) {
  const lines = [];
  for (const section of reportSections(report, settings)) {
    lines.push(csvEscape(section.name));
    lines.push(section.columns.map(csvEscape).join(','));
    section.rows.forEach((row) => lines.push(row.map(csvEscape).join(',')));
    lines.push('');
  }
  downloadText(`\uFEFF${lines.join('\r\n')}`, filename(report, 'csv'), 'text/csv;charset=utf-8');
}

export async function exportExcel(report, settings) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const section of reportSections(report, settings)) {
    const sheet = XLSX.utils.aoa_to_sheet([section.columns, ...section.rows]);
    sheet['!cols'] = section.columns.map((column, i) => ({
      wch: Math.min(50, Math.max(12, column.length + 2, ...section.rows.map((r) => String(r[i] ?? '').length + 2))),
    }));
    section.columns.forEach((column, c) => {
      section.rows.forEach((row, r) => {
        const cell = sheet[XLSX.utils.encode_cell({ r: r + 1, c })];
        if (!cell || cell.t !== 'n') return;
        const label = section.name === 'Summary' ? row[0] : column;
        if (isMoneyLabel(label)) cell.z = '#,##0.00;[Red]-#,##0.00';
      });
    });
    if (section.name !== 'Summary') {
      sheet['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: 0, c: 0 },
          e: { r: section.rows.length, c: section.columns.length - 1 },
        }),
      };
    }
    XLSX.utils.book_append_sheet(book, sheet, section.name.slice(0, 31));
  }
  const output = XLSX.write(book, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    filename(report, 'xlsx'),
  );
}

function isMoneyLabel(label) {
  return /income|tips|expense|profit|loss|amount|received|discounts|average ticket/i.test(label)
    && !/transactions/i.test(label);
}

function pdfText(value) {
  return String(value ?? '')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, '');
}

export async function exportPDF(report, settings = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 36;
  const usable = width - margin * 2;
  let y = margin;

  const currency = settings.currency || 'USD';
  const format = (value) => {
    const formatted = formatMoney(value, settings);
    // Use the currency code when the standard PDF font cannot render its symbol.
    if (/[^\x20-\x7E\xA1-\xFF]/.test(formatted)) return `${currency} ${num(value).toFixed(2)}`;
    return formatted;
  };

  const newPage = () => {
    doc.addPage();
    y = margin;
  };
  const ensure = (space) => {
    if (y + space > height - 42) newPage();
  };

  doc.setFillColor(155, 98, 82);
  doc.rect(0, 0, width, 8, 'F');
  doc.setFont('times', 'bold');
  doc.setFontSize(25);
  doc.setTextColor(61, 48, 43);
  doc.text(pdfText(settings.businessName || 'Sané Beauty'), margin, y + 20);
  y += 43;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(14);
  doc.text('Financial report', margin, y);
  y += 18;
  doc.setFontSize(9);
  doc.setTextColor(110, 95, 88);
  const contact = [settings.address, settings.phone, settings.email].filter(Boolean).join('  |  ');
  if (contact) {
    const lines = doc.splitTextToSize(pdfText(contact), usable);
    doc.text(lines, margin, y);
    y += lines.length * 12;
  }
  doc.text(pdfText(`Generated ${formatDate(today(), settings)}`), margin, y);
  y += 24;

  const sections = reportSections(report, settings);
  for (const section of sections) {
    ensure(85);
    doc.setFont('times', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(61, 48, 43);
    doc.text(pdfText(section.name), margin, y);
    y += 12;

    const indexes = section.pdf || section.columns.map((_, i) => i);
    const weights = section.pdfWeights || indexes.map((_, i) => (i === 0 ? 1.8 : 1));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (usable * w) / totalWeight);
    const headers = indexes.map((i) => section.columns[i]);

    const drawRow = (values, header = false, shade = false, source = null) => {
      doc.setFont('helvetica', header ? 'bold' : 'normal');
      doc.setFontSize(8.5);
      const cells = values.map((v, i) => doc.splitTextToSize(pdfText(v) || ' ', Math.max(10, widths[i] - 10)));
      const lineCount = Math.max(1, ...cells.map((c) => c.length));
      const rowHeight = lineCount * 11 + 9;

      if (y + rowHeight > height - 42) {
        newPage();
        if (!header) {
          drawRow(headers, true);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
        }
      }

      if (header) doc.setFillColor(155, 98, 82);
      else if (shade) doc.setFillColor(248, 241, 236);
      else doc.setFillColor(255, 255, 255);
      doc.rect(margin, y, usable, rowHeight, 'F');

      let x = margin;
      cells.forEach((lines, i) => {
        doc.setTextColor(header ? 255 : 61, header ? 255 : 48, header ? 255 : 43);
        if (!header && section.name === 'Summary' && i === 1 && /Net (profit|loss)/.test(String(source?.[0]))) {
          if (report.profit < 0) doc.setTextColor(189, 81, 75);
          else doc.setTextColor(61, 128, 92);
        }
        doc.text(lines, x + 5, y + 13);
        x += widths[i];
      });
      y += rowHeight;
    };

    drawRow(headers, true);
    if (!section.rows.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(110, 95, 88);
      doc.text('No entries for this period.', margin + 5, y + 16);
      y += 26;
    } else {
      section.rows.forEach((row, r) => {
        const values = indexes.map((i) => {
          const value = row[i];
          if (typeof value === 'number') {
            const label = section.name === 'Summary' ? row[0] : section.columns[i];
            return isMoneyLabel(label) ? format(value) : String(value);
          }
          if (section.columns[i] === 'Date' && value) return formatDate(value, settings);
          return value;
        });
        drawRow(values, false, r % 2 === 0, row);
      });
    }
    y += 25;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 105, 98);
    doc.text(pdfText(`${settings.businessName || 'Sané Beauty'} - ${currency}`), margin, height - 22);
    doc.text(`Page ${i} of ${pages}`, width - margin, height - 22, { align: 'right' });
  }
  downloadBlob(doc.output('blob'), filename(report, 'pdf'));
}
