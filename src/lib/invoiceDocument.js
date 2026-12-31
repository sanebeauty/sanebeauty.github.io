import { findById } from './domain.js';
import { invoiceSummary, lineTotal } from './invoices.js';
import { receiptPages, wrapText } from './receipts.js';
import { formatDate, num } from './utils.js';

const LETTER_CURRENCIES = ['USD', 'CAD', 'MXN'];

/** Load the salon's logo (or the app's mark) so it can be drawn on documents. */
export async function loadLogo(settings) {
  try {
    let src = settings.logo;
    if (!src) {
      const response = await fetch(`${import.meta.env.BASE_URL}icons/icon-192.png`);
      if (!response.ok) return null;
      const blob = await response.blob();
      src = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }
    const image = new Image();
    image.src = src;
    await image.decode();
    return { src, image, width: image.width, height: image.height };
  } catch {
    return null; // The invoice is still complete without a logo.
  }
}

/** Everything the PDF, image and printed invoice need. Works with the receipt renderers. */
export function buildInvoiceDocument(data, settings, id, logo = null) {
  const invoice = findById(data.invoices, id);
  if (!invoice) return null;
  const summary = invoiceSummary(data, invoice);
  return {
    title: 'Invoice',
    layout: invoiceLayout,
    pageFormat: LETTER_CURRENCIES.includes(settings.currency) ? 'letter' : 'a4',
    logo,
    number: invoice.number,
    status: summary.status,
    business: {
      name: settings.businessName || 'Sané Beauty',
      lines: [
        settings.address,
        [settings.phone, settings.email].filter(Boolean).join(' · '),
        settings.website,
        settings.taxId ? `Tax ID: ${settings.taxId}` : '',
      ].filter(Boolean),
      footer: settings.receiptFooter || '',
    },
    client: findById(data.clients, invoice.clientId) || { name: 'Unknown client' },
    date: formatDate(invoice.date, settings),
    dueDate: invoice.dueDate ? formatDate(invoice.dueDate, settings) : '',
    items: invoice.items.map((i) => ({
      name: i.name, description: i.description || '', quantity: num(i.quantity), price: num(i.price), amount: lineTotal(i),
    })),
    subtotal: summary.subtotal,
    discount: summary.discount,
    discountLabel: invoice.discountType === 'percent' ? `Discount (${num(invoice.discount)}%)` : 'Discount',
    tax: summary.tax,
    taxLabel: `${invoice.taxLabel || 'Tax'} (${num(invoice.taxRate)}%)`,
    tip: summary.tip,
    total: summary.total,
    paid: summary.paid,
    balance: summary.balance,
    payments: summary.payments.map((p) => ({
      label: `${p.kind === 'deposit' ? 'Deposit' : 'Payment'} · ${formatDate(p.date, settings)} · ${p.method || 'Other'}`,
      amount: num(p.amount),
    })),
    notes: invoice.notes || '',
  };
}

function invoiceLayout(doc, money, measure) {
  const width = 600;
  const margin = 40;
  const right = width - margin;
  const ink = '#3D302B';
  const muted = '#806F66';
  const accent = '#9B6252';
  const ops = [];
  let y = 0;

  // Draws wrapped text at a position and returns the y below it.
  const text = (value, x, top, { size = 12.5, font = 'sans', bold = false, color = ink, align = 'left', maxWidth = right - margin } = {}) => {
    let line = top;
    wrapText(String(value ?? ''), maxWidth, (s) => measure(s, size, font, bold)).forEach((part) => {
      ops.push({ type: 'text', text: part, x, y: line, size, font, bold, color, align });
      line += size * 1.4;
    });
    return line;
  };
  const line = (color = '#E8D9CE') => ops.push({ type: 'line', x: margin, x2: right, y, color });

  // Header
  const header = [];
  let textX = margin;
  if (doc.logo) {
    const scale = Math.min(110 / doc.logo.width, 62 / doc.logo.height);
    const w = doc.logo.width * scale;
    const h = doc.logo.height * scale;
    header.push({ type: 'image', src: doc.logo.src, image: doc.logo.image, x: margin, y: 32, width: w, height: h, keep: true });
    textX = margin + w + 16;
  }
  const cream = '#FFF9F3';
  let leftY = text(doc.business.name, textX, 28, { size: 27, font: 'serif', bold: true, color: cream, maxWidth: 390 - textX }) + 4;
  doc.business.lines.forEach((l) => { leftY = text(l, textX, leftY, { size: 10.5, color: cream, maxWidth: 390 - textX }); });
  let rightY = text('INVOICE', right, 32, { size: 22, bold: true, color: cream, align: 'right', maxWidth: 160 });
  rightY = text(doc.number, right, rightY + 2, { size: 13, color: cream, align: 'right', maxWidth: 160 });
  y = Math.max(leftY, rightY, 94) + 24;
  ops.unshift({ type: 'rect', x: 0, y: 0, width, height: y, color: '#7D493C' }, ...header);
  y += 26;

  // Client and dates
  const top = y;
  let clientY = text('BILL TO', margin, top, { size: 10, bold: true, color: accent }) + 3;
  clientY = text(doc.client.name, margin, clientY, { size: 15, bold: true, maxWidth: 290 });
  [doc.client.phone, doc.client.email, doc.client.address].filter(Boolean)
    .forEach((l) => { clientY = text(l, margin, clientY, { size: 11.5, color: muted, maxWidth: 290 }); });
  let metaY = top;
  [['Invoice date', doc.date], doc.dueDate && ['Due date', doc.dueDate], ['Status', doc.status]].filter(Boolean).forEach(([label, value]) => {
    text(label, 380, metaY, { size: 11.5, color: muted, maxWidth: 80 });
    metaY = text(value, right, metaY, { size: 11.5, bold: true, align: 'right', maxWidth: 100 }) + 3;
  });
  y = Math.max(clientY, metaY) + 24;

  // Lines
  ops.push({ type: 'rect', x: margin, y, width: right - margin, height: 26, color: '#F5E7DF', keep: true });
  const head = { size: 10, bold: true, color: accent };
  const columns = { quantity: 370, price: 465, amount: right - 10 };
  text('SERVICE', margin + 10, y + 7, head);
  text('QTY', columns.quantity, y + 7, { ...head, align: 'right' });
  text('PRICE', columns.price, y + 7, { ...head, align: 'right' });
  text('AMOUNT', columns.amount, y + 7, { ...head, align: 'right' });
  y += 38;
  doc.items.forEach((item) => {
    text(String(item.quantity), columns.quantity, y, { align: 'right' });
    text(money(item.price), columns.price, y, { align: 'right' });
    text(money(item.amount), columns.amount, y, { align: 'right' });
    let itemY = text(item.name, margin + 10, y, { bold: true, maxWidth: 270 });
    if (item.description) itemY = text(item.description, margin + 10, itemY, { size: 11, color: muted, maxWidth: 270 });
    y = itemY + 9;
    line();
    y += 11;
  });
  y += 5;

  // Totals
  const total = (label, value, options = {}) => {
    const size = options.size || 12.5;
    text(value, columns.amount, y, { ...options, align: 'right', maxWidth: 150 });
    y = text(label, 300, y, { ...options, size, maxWidth: 150 }) + 6;
  };
  total('Subtotal', money(doc.subtotal));
  if (doc.discount) total(doc.discountLabel, `-${money(doc.discount)}`);
  if (doc.tax) total(doc.taxLabel, money(doc.tax));
  if (doc.tip) total('Tip', money(doc.tip));
  y += 3;
  total('Total', money(doc.total), { size: 17, bold: true });
  if (doc.paid) total('Paid', `-${money(doc.paid)}`);
  total('Balance due', money(doc.balance), { size: 15, bold: true, color: accent });

  if (doc.payments.length) {
    y += 14;
    y = text('PAYMENTS RECEIVED', margin, y, { size: 10, bold: true, color: accent }) + 5;
    doc.payments.forEach((p) => {
      text(money(p.amount), columns.amount, y, { size: 11.5, align: 'right' });
      y = text(p.label, margin, y, { size: 11.5, maxWidth: 380 }) + 4;
    });
  }
  if (doc.notes) {
    y += 14;
    y = text('NOTES', margin, y, { size: 10, bold: true, color: accent }) + 5;
    y = text(doc.notes, margin, y, { size: 11.5, color: muted });
  }
  if (doc.business.footer) {
    y += 20;
    line();
    y += 16;
    y = text(doc.business.footer, width / 2, y, { size: 12, font: 'serif', color: muted, align: 'center', maxWidth: 420 });
  }
  return { width, height: Math.ceil(y), ops, pageMargin: 30 };
}

/** Open the browser's print dialog with the invoice pages. */
export async function printInvoice(doc, money) {
  const pages = await receiptPages(doc, money);
  const frame = document.createElement('iframe');
  frame.title = `Invoice ${doc.number}`;
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  document.body.appendChild(frame);
  const page = frame.contentDocument;
  page.title = `${doc.business.name} ${doc.number}`;
  const style = page.createElement('style');
  style.textContent = `@page{size:${doc.pageFormat};margin:0}body{margin:0}`
    + 'img{display:block;width:100%;max-height:100vh;object-fit:contain;break-after:page}img:last-child{break-after:auto}';
  page.head.appendChild(style);
  await Promise.all(pages.map((src) => {
    const img = page.createElement('img');
    img.src = src;
    page.body.appendChild(img);
    return img.decode();
  }));
  frame.contentWindow.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500));
  frame.contentWindow.focus();
  frame.contentWindow.print();
}
