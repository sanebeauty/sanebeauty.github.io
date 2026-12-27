// Shared date, formatting, and file helpers. Dates are stored as local YYYY-MM-DD strings.

export const uid = () => {
  if (globalThis.crypto?.randomUUID && globalThis.isSecureContext) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const round = (n, digits = 2) => {
  const f = 10 ** digits;
  return Math.round(((Number(n) || 0) + Number.EPSILON) * f) / f;
};
export const num = (n) => (n === '' || n == null || Number.isNaN(Number(n)) ? 0 : Number(n));
export const sum = (items, fn = (x) => x) => round(items.reduce((a, x) => a + num(fn(x)), 0));

export function toDate(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (!value) return new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(value);
}

export function ymd(date = new Date()) {
  const d = toDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const today = () => ymd(new Date());
export function addDays(date, days) {
  const d = toDate(date);
  d.setDate(d.getDate() + days);
  return ymd(d);
}
export function addMonths(date, months) {
  const d = toDate(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return ymd(d);
}
export function diffDays(a, b) {
  const x = toDate(String(a).slice(0, 10));
  const y = toDate(String(b).slice(0, 10));
  return Math.round((Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) - Date.UTC(y.getFullYear(), y.getMonth(), y.getDate())) / 86400000);
}
export function startOfWeek(date) {
  const d = toDate(date);
  const offset = (d.getDay() + 6) % 7; // Monday
  return addDays(ymd(d), -offset);
}
export const startOfMonth = (date = today()) => `${ymd(date).slice(0, 7)}-01`;
export function endOfMonth(date = today()) {
  const d = toDate(date);
  return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
export const minutes = (time = '00:00') => {
  const [h, m] = String(time || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
export function timeFromMinutes(total) {
  const t = Math.max(0, Math.min(24 * 60 - 1, Math.round(total)));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
export function nowTime() {
  const d = new Date();
  return timeFromMinutes(d.getHours() * 60 + d.getMinutes());
}

export function formatDate(value, settings = {}) {
  if (!value) return '—';
  let d;
  if (typeof value === 'string' && value.length > 10 && value.includes('T')) {
    d = new Date(value);
  } else d = toDate(value);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  switch (settings.dateFormat) {
    case 'DD/MM/YYYY': return `${day}/${month}/${year}`;
    case 'MM/DD/YYYY': return `${month}/${day}/${year}`;
    case 'YYYY-MM-DD': return `${year}-${month}-${day}`;
    case 'DD.MM.YYYY': return `${day}.${month}.${year}`;
    default: return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
}

export function formatTime(time, settings = {}) {
  if (!time) return '';
  if (settings.timeFormat === '24') return time;
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

export function formatMoney(value, settings = {}) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: settings.currency || 'USD' }).format(num(value));
  } catch {
    return `${settings.currency || 'USD'} ${num(value).toFixed(2)}`;
  }
}

export function formatDuration(mins) {
  const m = Math.round(num(mins));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
}

export const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0] || '').join('').toUpperCase() || '?';

export const cleanPhone = (phone = '') => String(phone).replace(/[^\d+]/g, '');
export const whatsappPhone = (phone = '') => String(phone).replace(/\D/g, '');

export function contactLinks(client = {}, message = '', subject = 'Sané Beauty') {
  const phone = cleanPhone(client.phone);
  return {
    call: phone ? `tel:${phone}` : '',
    sms: phone ? `sms:${phone}?&body=${encodeURIComponent(message)}` : '',
    whatsapp: phone ? `https://wa.me/${whatsappPhone(phone)}?text=${encodeURIComponent(message)}` : '',
    email: client.email ? `mailto:${client.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}` : '',
  };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text, filename, type = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type }), filename);
}

// Compress uploaded photos before storing them, keeping offline storage and sync lightweight.
export function readImage(file, maxSize = 1000, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Please choose an image.'));
    if (!file.type.startsWith('image/')) return reject(new Error('Please choose an image file.'));
    if (file.size > 20 * 1024 * 1024) return reject(new Error('Please choose an image smaller than 20 MB.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('This image could not be read.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This image format is not supported. Try JPG, PNG, or WebP.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function csvEscape(value) {
  let s = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Prevent spreadsheet formula injection.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows, columns) {
  if (!columns) {
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    columns = keys.map((k) => ({ key: k, label: k }));
  }
  const lines = [columns.map((c) => csvEscape(c.label)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((c) => csvEscape(typeof c.value === 'function' ? c.value(row) : row[c.key])).join(','));
  }
  return lines.join('\r\n');
}

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '');

export function bytesToBase64(bytes) {
  let s = '';
  new Uint8Array(bytes).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s);
}
export function base64ToBytes(str) {
  return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
}

export async function hashSecret(secret, salt = uid()) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure sign-in requires HTTPS or localhost. Open the app over a secure connection.');
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 150000, hash: 'SHA-256' },
    key,
    256,
  );
  return { salt, hash: bytesToBase64(bits) };
}
