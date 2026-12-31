import { jsPDF } from 'jspdf';
import { findById, appointmentServices, recordTitle, recordTotal } from './domain.js';
import { downloadBlob, formatDate, formatTime, num, round, sum } from './utils.js';
import { getDeposits } from '../components/clients/recordState.js';

export function buildReceipt(data, settings, { recordId, paymentId } = {}) {
  const payment = paymentId ? findById(data.payments, paymentId) : null;
  if (paymentId && !payment && !recordId) return null;

  let record = recordId ? findById(data.service_records, recordId) : null;
  if (!record && payment?.kind === 'service') {
    record = findById(data.service_records, payment.recordId)
      || data.service_records.find((r) => r.appointmentId && r.appointmentId === payment.appointmentId);
  }

  const business = {
    name: settings.businessName || 'Sané Beauty',
    lines: [
      settings.ownerName,
      settings.address,
      [settings.phone, settings.email].filter(Boolean).join(' · '),
      settings.website,
      settings.taxId ? `Tax ID: ${settings.taxId}` : '',
    ].filter(Boolean),
    footer: settings.receiptFooter || '',
  };

  if (record) {
    const client = findById(data.clients, record.clientId);
    const deposits = getDeposits(data, record);
    const deposit = sum(deposits, (p) => p.amount);
    const total = recordTotal(record);
    const depositMethods = [...new Set(deposits.map((p) => p.method).filter(Boolean))];
    return {
      number: `SB-${String(record.id).slice(-8).toUpperCase()}`,
      title: 'Receipt',
      business,
      client: client || { name: 'Unknown client' },
      date: formatDate(record.date, settings),
      time: formatTime(record.time, settings),
      items: (record.services || []).length
        ? record.services.map((s) => ({ name: s.name, description: s.categoryName || '', amount: num(s.price) }))
        : [{ name: recordTitle(record), description: '', amount: num(record.price) }],
      price: num(record.price),
      discount: num(record.discount),
      tip: num(record.tip),
      deposit,
      total,
      balance: round(total - deposit),
      paymentMethod: record.paymentMethod || '',
      depositMethods: depositMethods.join(', '),
      isDeposit: false,
    };
  }

  if (!payment) return null;
  const client = findById(data.clients, payment.clientId);
  const appointment = payment.appointmentId ? findById(data.appointments, payment.appointmentId) : null;
  const isDeposit = payment.kind === 'deposit';
  const tip = num(payment.tip);
  const amount = num(payment.amount);
  const price = payment.price != null && payment.price !== '' ? num(payment.price) : round(amount - tip + num(payment.discount));
  const services = isDeposit && appointment ? appointmentServices(data, appointment.id) : [];

  return {
    number: `SB-${String(payment.id).slice(-8).toUpperCase()}`,
    title: isDeposit ? 'Deposit receipt' : 'Receipt',
    business,
    client: client || { name: payment.clientName || payment.customerName || 'Walk-in customer' },
    date: formatDate(payment.date, settings),
    time: formatTime(payment.time, settings),
    items: [{
      name: payment.description || payment.category || 'Payment',
      description: [payment.category, services.map((s) => s.name).join(', ')].filter(Boolean).join(' · '),
      amount: price,
    }],
    price,
    discount: num(payment.discount),
    tip,
    deposit: isDeposit ? amount : num(payment.deposit),
    total: isDeposit && appointment ? num(appointment.price) : amount,
    balance: isDeposit && appointment ? Math.max(0, round(num(appointment.price) - amount)) : 0,
    paymentMethod: payment.method || '',
    depositMethods: '',
    isDeposit,
    paid: amount,
    notes: payment.notes || '',
  };
}

function createLayout(receipt, money, measure) {
  const width = 600;
  const margin = 40;
  const inner = width - margin * 2;
  const ops = [];
  let y = 0;

  const text = (value, x, options = {}) => {
    const size = options.size || 14;
    const font = options.font || 'sans';
    const bold = Boolean(options.bold);
    const color = options.color || '#3D302B';
    const align = options.align || 'left';
    const maxWidth = options.maxWidth || inner;
    const lineHeight = options.lineHeight || size * 1.4;
    const lines = wrapText(String(value ?? ''), maxWidth, (s) => measure(s, size, font, bold));
    lines.forEach((line) => {
      ops.push({ type: 'text', text: line, x, y, size, font, bold, color, align });
      y += lineHeight;
    });
  };

  const divider = () => {
    y += 10;
    ops.push({ type: 'line', x: margin, x2: width - margin, y, color: '#E8D9CE' });
    y += 24;
  };

  const row = (label, value, options = {}) => {
    const size = options.size || 14;
    const start = y;
    const valueWidth = 150;
    text(label, margin, { size, bold: options.bold, color: options.color, maxWidth: inner - valueWidth - 12 });
    const end = y;
    y = start;
    text(value, width - margin, { size, bold: options.bold, color: options.color, align: 'right', maxWidth: valueWidth });
    y = Math.max(end, y) + (options.gap ?? 5);
  };

  // Header is filled separately once the header height is known.
  y = 36;
  text(receipt.business.name, width / 2, { size: 34, font: 'serif', bold: true, align: 'center', color: '#FFF9F3' });
  y += 8;
  receipt.business.lines.forEach((line) => text(line, width / 2, { size: 12, align: 'center', color: '#FFF9F3' }));
  y += 24;
  ops.unshift({ type: 'rect', x: 0, y: 0, width, height: y, color: '#7D493C' });
  y += 30;

  text(receipt.title, margin, { size: 25, font: 'serif', bold: true });
  text(`No. ${receipt.number}`, margin, { size: 12, color: '#806F66' });
  text([receipt.date, receipt.time].filter(Boolean).join(' · '), margin, { size: 13, color: '#806F66' });
  divider();

  text('CLIENT', margin, { size: 11, bold: true, color: '#9B6252' });
  y += 3;
  text(receipt.client.name || 'Walk-in customer', margin, { size: 16, bold: true });
  [receipt.client.phone, receipt.client.email, receipt.client.address].filter(Boolean)
    .forEach((line) => text(line, margin, { size: 13, color: '#806F66' }));
  divider();

  text('SERVICES', margin, { size: 11, bold: true, color: '#9B6252' });
  y += 7;
  receipt.items.forEach((item) => {
    row(item.name, money(item.amount), { gap: 0 });
    if (item.description) text(item.description, margin, { size: 12, color: '#806F66', maxWidth: inner - 160 });
    y += 10;
  });
  divider();

  row('Price', money(receipt.price));
  row('Discount', receipt.discount ? `-${money(receipt.discount)}` : money(0));
  row('Tip', money(receipt.tip));
  divider();
  row(receipt.isDeposit ? 'Estimated appointment total' : 'Total', money(receipt.total), { size: 19, bold: true });
  row('Deposit', money(receipt.deposit));
  if (receipt.isDeposit) {
    row('Remaining balance', money(receipt.balance), { size: 16, bold: true, color: '#9B6252' });
  } else {
    row('Balance after deposit', money(receipt.balance), { size: 16, bold: true, color: '#9B6252' });
  }
  divider();

  text(`Payment method: ${receipt.paymentMethod || '—'}`, margin, { size: 13 });
  if (receipt.deposit > 0 && receipt.depositMethods) {
    text(`Deposit payment method: ${receipt.depositMethods}`, margin, { size: 13 });
  }
  if (receipt.notes) {
    y += 8;
    text(receipt.notes, margin, { size: 12, color: '#806F66' });
  }
  if (receipt.business.footer) {
    divider();
    text(receipt.business.footer, width / 2, { size: 13, font: 'serif', align: 'center', color: '#806F66' });
  }
  y += 32;
  return { width, height: Math.ceil(y), ops };
}

export function wrapText(value, maxWidth, measure) {
  const result = [];
  for (const paragraph of value.split(/\r?\n/)) {
    if (!paragraph) {
      result.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        result.push(line);
        line = '';
      }
      if (measure(word) <= maxWidth) {
        line = word;
      } else {
        for (const char of word) {
          if (line && measure(line + char) > maxWidth) {
            result.push(line);
            line = '';
          }
          line += char;
        }
      }
    }
    if (line) result.push(line);
  }
  return result;
}

const canvasFont = (size, font, bold) =>
  `${bold ? '600' : '400'} ${size}px ${font === 'serif' ? '"Playfair Display", Georgia, serif' : 'Inter, Arial, sans-serif'}`;

function drawOp(ctx, op) {
  if (op.type === 'rect') {
    ctx.fillStyle = op.color;
    ctx.fillRect(op.x, op.y, op.width, op.height);
  } else if (op.type === 'image') {
    ctx.drawImage(op.image, op.x, op.y, op.width, op.height);
  } else if (op.type === 'line') {
    ctx.strokeStyle = op.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(op.x, op.y);
    ctx.lineTo(op.x2, op.y);
    ctx.stroke();
  } else {
    ctx.font = canvasFont(op.size, op.font, op.bold);
    ctx.fillStyle = op.color;
    ctx.textAlign = op.align;
    ctx.fillText(op.text, op.x, op.y);
  }
}

// Split a layout into pages while keeping each text line intact.
// Continuation pages start below the layout's page margin, when it has one.
function paginate(layout, available) {
  const margin = layout.pageMargin || 0;
  const pages = [];
  let start = 0;
  // Blank space after the last line never needs a page of its own.
  while (start < layout.height && layout.ops.some((op) => op.y >= start)) {
    const offset = pages.length ? margin : 0;
    let end = Math.min(layout.height, start + available - offset - margin);
    if (end < layout.height) {
      const bottom = (op) => op.y + (op.type === 'text' ? op.size * 1.4 : op.height);
      const crossing = layout.ops
        .filter((op) => (op.type === 'text' || op.keep) && op.y > start && op.y < end && bottom(op) > end)
        .map((op) => op.y);
      if (crossing.length) end = Math.min(...crossing);
    }
    pages.push({ start, end, offset });
    start = end;
  }
  return pages;
}

const pageFormat = (receipt) => receipt.pageFormat || 'a4';
const layoutOf = (receipt, money, measure) => (receipt.layout || createLayout)(receipt, money, measure);

/** Render each page as a PNG data URL, for printing. */
export async function receiptPages(receipt, money) {
  try { await document.fonts?.ready; } catch { /* Use fallback fonts. */ }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not prepare the pages.');
  const layout = layoutOf(receipt, money, (s, size, font, bold) => {
    ctx.font = canvasFont(size, font, bold);
    return ctx.measureText(s).width;
  });
  const height = layout.width * (pageFormat(receipt) === 'letter' ? 11 / 8.5 : 297 / 210);
  const scale = 2.5;
  return paginate(layout, height).map(({ start, end, offset }) => {
    canvas.width = Math.round(layout.width * scale);
    canvas.height = Math.floor(height * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, offset, layout.width, end - start);
    ctx.clip();
    ctx.translate(0, offset - start);
    ctx.textBaseline = 'top';
    layout.ops.forEach((op) => drawOp(ctx, op));
    ctx.restore();
    return canvas.toDataURL('image/png');
  });
}

export async function receiptImage(receipt, money) {
  if (document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* Use fallback fonts. */ }
  }
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not create the receipt image.');
  const layout = layoutOf(receipt, money, (s, size, font, bold) => {
    ctx.font = canvasFont(size, font, bold);
    return ctx.measureText(s).width;
  });
  const scale = Math.min(2, 16000 / layout.height);
  canvas.width = Math.ceil(layout.width * scale);
  canvas.height = Math.ceil(layout.height * scale);
  ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = 'top';
  layout.ops.forEach((op) => drawOp(ctx, op));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The receipt image could not be created.')), 'image/png');
  });
}

export function receiptPDF(receipt, money) {
  const doc = new jsPDF({ unit: 'pt', format: pageFormat(receipt), orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const setFont = (size, font, bold) => {
    doc.setFont(font === 'serif' ? 'times' : 'helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
  };
  const clean = (s) => String(s)
    .replace(/[\u202f\u00a0]/g, ' ')
    .replace(/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac]/g, (ch) => {
      const normalized = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return /^[\u0000-\u00ff]+$/.test(normalized) ? normalized : ch;
    });

  const layout = layoutOf(receipt, money, (s, size, font, bold) => {
    setFont(size, font, bold);
    return doc.getTextWidth(clean(s));
  });

  const scale = pageWidth / layout.width;
  const available = pageHeight / scale;

  paginate(layout, available).forEach(({ start, end: to, offset }, index) => {
    if (index > 0) doc.addPage();
    const from = start - offset;
    for (const op of layout.ops) {
      if (op.type === 'rect') {
        const top = Math.max(start, op.y);
        const bottom = Math.min(to, op.y + op.height);
        if (bottom <= top) continue;
        doc.setFillColor(op.color);
        doc.rect(op.x * scale, (top - from) * scale, op.width * scale, (bottom - top) * scale, 'F');
      } else if (op.y >= start && op.y < to) {
        if (op.type === 'image') {
          doc.addImage(op.src, op.x * scale, (op.y - from) * scale, op.width * scale, op.height * scale);
        } else if (op.type === 'line') {
          doc.setDrawColor(op.color);
          doc.setLineWidth(0.7);
          doc.line(op.x * scale, (op.y - from) * scale, op.x2 * scale, (op.y - from) * scale);
        } else {
          setFont(op.size * scale, op.font, op.bold);
          doc.setTextColor(op.color);
          doc.text(clean(op.text), op.x * scale, (op.y - from + op.size) * scale, { align: op.align });
        }
      }
    }
  });
  doc.setProperties({ title: `${receipt.business.name} — ${receipt.number}`, creator: receipt.business.name });
  return doc.output('blob');
}

export async function deliverReceipt(receipt, money, format = 'pdf', share = true) {
  let blob;
  if (format === 'pdf') {
    const content = JSON.stringify(receipt) + [receipt.price, receipt.discount, receipt.tip, receipt.total, receipt.deposit, receipt.balance].map(money).join(' ');
    const unsupported = /[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac\u202f]/.test(content);
    if (unsupported) {
      // Preserve characters that the PDF's built-in fonts cannot display.
      const doc = new jsPDF({ unit: 'pt', format: pageFormat(receipt) });
      (await receiptPages(receipt, money)).forEach((page, index) => {
        if (index) doc.addPage();
        doc.addImage(page, 'PNG', 0, 0, doc.internal.pageSize.getWidth(), doc.internal.pageSize.getHeight());
      });
      blob = doc.output('blob');
    } else {
      blob = receiptPDF(receipt, money);
    }
  } else {
    blob = await receiptImage(receipt, money);
  }
  const filename = `${(receipt.business.name || 'Sané Beauty').replace(/[^\p{L}\p{N}]+/gu, '-')}-${receipt.number}.${format === 'pdf' ? 'pdf' : 'png'}`;
  if (share && typeof navigator !== 'undefined' && navigator.share && typeof File !== 'undefined') {
    const file = new File([blob], filename, { type: format === 'pdf' ? 'application/pdf' : 'image/png' });
    let supported = false;
    try {
      supported = Boolean(navigator.canShare && navigator.canShare({ files: [file] }));
    } catch {
      supported = false;
    }
    if (supported) {
      try {
        await navigator.share({ files: [file], title: `${receipt.business.name} ${receipt.title.toLowerCase()}`, text: `${receipt.title} ${receipt.number}` });
        return 'shared';
      } catch (error) {
        if (error?.name === 'AbortError') return 'cancelled';
        // Fall back to downloading if the device cannot open the share sheet.
      }
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}
