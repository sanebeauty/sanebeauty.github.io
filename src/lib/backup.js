import { removeLegacyDemo } from './cleanup.js';
import { TABLES, emptyData } from './constants.js';
import { downloadText, downloadBlob, toCSV, parseCSV, today } from './utils.js';

export function backupObject(data) {
  return {
    app: 'Sané Beauty',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: Object.fromEntries(TABLES.map((t) => [t, data[t] || []])),
  };
}

export function exportJSON(data) {
  downloadText(JSON.stringify(backupObject(data), null, 2), `sane-beauty-backup-${today()}.json`, 'application/json');
}

// A single CSV file contains every collection, preserving the original JSON
// value of each field so the complete backup can be restored losslessly.
export function exportCSV(data) {
  const lines = ['table,id,field,type,value'];
  const escape = (v) => `"${String(v).replace(/"/g, '""')}"`;
  for (const table of TABLES) {
    for (const item of data[table] || []) {
      for (const [field, value] of Object.entries(item)) {
        if (value === undefined) continue;
        const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
        const encoded = type === 'object' || type === 'array' ? JSON.stringify(value) : value === null ? '' : String(value);
        lines.push([table, item.id, field, type, encoded].map(escape).join(','));
      }
    }
  }
  downloadText('\uFEFF' + lines.join('\r\n'), `sane-beauty-backup-${today()}.csv`, 'text/csv;charset=utf-8');
}

export async function exportSpreadsheet(data) {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  for (const table of TABLES) {
    const rows = (data[table] || []).map((item) => Object.fromEntries(
      Object.entries(item).map(([k, v]) => {
        let value = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
        // Excel cells are limited to 32,767 characters.
        if (typeof value === 'string' && value.length > 32767) value = '[Image omitted from spreadsheet; use JSON backup]';
        return [k, value];
      }),
    ));
    const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{}]);
    XLSX.utils.book_append_sheet(workbook, sheet, table.slice(0, 31));
  }
  const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `sane-beauty-data-${today()}.xlsx`,
  );
}

export function exportTableCSV(data, table) {
  downloadText('\uFEFF' + toCSV(data[table] || []), `sane-beauty-${table}-${today()}.csv`, 'text/csv;charset=utf-8');
}

export function validateBackup(input) {
  const data = input?.data || input;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('This file is not a valid Sané Beauty backup.');
  if (!TABLES.some((t) => Array.isArray(data[t]))) throw new Error('This file does not contain Sané Beauty data.');
  const result = emptyData();
  for (const table of TABLES) {
    const list = data[table] ?? [];
    if (!Array.isArray(list)) throw new Error(`The backup section "${table}" is invalid.`);
    const ids = new Set();
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id) {
        throw new Error(`The backup contains an invalid record in "${table}".`);
      }
      if (ids.has(item.id)) throw new Error(`The backup contains duplicate records in "${table}".`);
      ids.add(item.id);
    }
    result[table] = list;
  }
  if (result.settings.length > 1 || (result.settings.length === 1 && result.settings[0].id !== 'settings')) {
    throw new Error('The backup settings are invalid.');
  }
  return removeLegacyDemo({ data: result, outbox: [] }).data;
}

export function parseBackup(text, filename = '') {
  if (filename.toLowerCase().endsWith('.csv') || /^\uFEFF?table,id,field,type,value/.test(text) || text.replace(/^\uFEFF/, '').startsWith('"table","id"')) {
    const rows = parseCSV(text);
    const header = rows.shift();
    if (!header || header.join(',') !== 'table,id,field,type,value') {
      throw new Error('Choose a full CSV backup exported by Sané Beauty.');
    }
    const maps = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
    for (const [table, id, field, type, value] of rows) {
      if (!TABLES.includes(table)) throw new Error(`Unknown backup section: ${table}`);
      if (['__proto__', 'constructor', 'prototype'].includes(field)) throw new Error('The backup contains an invalid field.');
      if (!maps[table].has(id)) maps[table].set(id, { id });
      let parsed = value;
      try {
        if (type === 'number') {
          parsed = Number(value);
          if (!Number.isFinite(parsed)) throw new Error();
        } else if (type === 'boolean') parsed = value === 'true';
        else if (type === 'null') parsed = null;
        else if (type === 'object' || type === 'array') parsed = JSON.parse(value);
        else if (type !== 'string') throw new Error();
      } catch {
        throw new Error(`Invalid value in backup section "${table}".`);
      }
      maps[table].get(id)[field] = parsed;
    }
    return validateBackup(Object.fromEntries(TABLES.map((t) => [t, [...maps[t].values()]])));
  }
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new Error('This file could not be read. Choose a JSON or full CSV backup.'); }
  return validateBackup(parsed);
}

export function restoreBackup(tx, incoming, mode = 'replace') {
  for (const table of TABLES) {
    if (mode === 'replace') {
      const incomingIds = new Set(incoming[table].map((x) => x.id));
      tx.all(table).slice().forEach((item) => {
        if (!incomingIds.has(item.id)) tx.delete(table, item.id);
      });
    }
    incoming[table].forEach((item) => tx.put(table, item));
  }
  if (!tx.all('settings').length) {
    throw new Error('The backup is missing business settings.');
  }
}
