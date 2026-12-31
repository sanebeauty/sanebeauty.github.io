import { useSyncExternalStore } from 'react';
import { TABLES, DEFAULT_SETTINGS, emptyData } from './constants.js';
import { createSeed } from './seed.js';
import { removeLegacyDemo } from './cleanup.js';
import { uid, hashSecret, validEmail } from './utils.js';
import {
  loadWorkspace, saveWorkspace, getWorkspaceKeys, getAccounts, saveAccount, readLocal, writeLocal,
} from './storage.js';
import { getSupabase, getCloudConfig } from './cloud.js';
import { assertAllowed, isAllowed } from './access.js';

/*
 * Offline-first store.
 * Every mutation is a transaction: all related records (for example a service,
 * its payment, and stock movements) are saved together in IndexedDB and queued
 * as one atomic cloud operation.
 */

let state = {
  initialized: false,
  user: null,
  data: emptyData(),
  pending: 0,
  syncStatus: 'local',
  syncError: '',
  lastSynced: null,
  locked: false,
};
let workspace = null; // { data, outbox, revision }
let workspaceKey = null;
let queue = Promise.resolve();
let syncing = null;
let syncAgain = false;
let channel = null;
let timer = null;
const listeners = new Set();
const broadcast = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sane-beauty') : null;

function emit(patch = {}) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export const getState = () => state;
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useStore() {
  return useSyncExternalStore(subscribe, getState);
}

function exclusive(fn) {
  const run = async () => {
    // Coordinate writes between tabs when the browser supports Web Locks.
    if (navigator.locks?.request) return navigator.locks.request('sane-beauty-store', fn);
    return fn();
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}

export const userKey = (user = state.user) =>
  user ? `${user.mode}:${user.project || ''}:${user.id}` : '';

export function getSettings(data = state.data) {
  const saved = data.settings?.[0] || {};
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    workingHours: { ...DEFAULT_SETTINGS.workingHours, ...(saved.workingHours || {}) },
  };
}

export class Transaction {
  constructor(data) {
    this.data = { ...data };
    this.changes = new Map();
  }
  all(table) {
    return this.data[table] || [];
  }
  get(table, id) {
    return this.all(table).find((item) => item.id === id);
  }
  find(table, predicate) {
    return this.all(table).filter(predicate);
  }
  put(table, item) {
    if (!TABLES.includes(table)) throw new Error(`Unknown collection: ${table}`);
    const value = { ...item, id: item.id || uid() };
    const before = this.get(table, value.id) || null;
    const key = `${table}:${value.id}`;
    const existing = this.changes.get(key);
    this.changes.set(key, { table, id: value.id, before: existing ? existing.before : before, after: value });
    const list = this.all(table);
    this.data[table] = before ? list.map((x) => (x.id === value.id ? value : x)) : [...list, value];
    return value;
  }
  update(table, id, patch) {
    const current = this.get(table, id);
    if (!current) throw new Error('This item no longer exists.');
    return this.put(table, { ...current, ...patch, id });
  }
  delete(table, id) {
    const before = this.get(table, id);
    if (!before) return;
    const key = `${table}:${id}`;
    const existing = this.changes.get(key);
    this.changes.set(key, { table, id, before: existing ? existing.before : before, after: null });
    this.data[table] = this.all(table).filter((x) => x.id !== id);
  }
  deleteWhere(table, predicate) {
    this.find(table, predicate).forEach((item) => this.delete(table, item.id));
  }
}

function applyChange(data, table, id, value) {
  if (!TABLES.includes(table)) return;
  const list = data[table] || [];
  const index = list.findIndex((x) => x.id === id);
  if (value == null) {
    if (index >= 0) data[table] = list.filter((x) => x.id !== id);
  } else if (index >= 0) {
    const next = list.slice();
    next[index] = value;
    data[table] = next;
  } else {
    data[table] = [...list, value];
  }
}

// Data saved by an older version has no invoices collection. That version may also have
// skipped invoices synced by another device, so pull everything from the cloud again.
function upgradeWorkspace(saved) {
  if (!saved || saved.data.invoices) return saved;
  return { ...saved, data: { ...emptyData(), ...saved.data }, revision: 0 };
}

async function refreshFromDisk() {
  if (!workspaceKey) return;
  const saved = upgradeWorkspace(await loadWorkspace(workspaceKey));
  if (saved) workspace = saved;
}

async function persist(next = workspace) {
  await saveWorkspace(workspaceKey, next);
  workspace = next;
  emit({ data: next.data, pending: next.outbox.length });
  broadcast?.postMessage({ key: workspaceKey });
}

if (broadcast) {
  broadcast.onmessage = async (event) => {
    if (event.data?.key && event.data.key === workspaceKey) {
      await exclusive(async () => {
        if (event.data.key !== workspaceKey) return;
        await refreshFromDisk();
        if (workspace) emit({ data: workspace.data, pending: workspace.outbox.length });
      });
    }
  };
}

/**
 * Run a synchronous mutation against a transaction.
 * Returns { result, changes }. Throws and saves nothing if the callback throws.
 */
export async function transact(callback) {
  const keyAtStart = workspaceKey;
  const output = await exclusive(async () => {
    if (!workspaceKey || !state.user) throw new Error('Please sign in to continue.');
    if (keyAtStart !== workspaceKey) throw new Error('Your session changed. Please try again.');
    await refreshFromDisk();
    const tx = new Transaction(workspace.data);
    const result = callback(tx);
    if (result && typeof result.then === 'function') {
      throw new Error('Transactions must be synchronous.');
    }
    const changes = [...tx.changes.values()].filter(
      (c) => JSON.stringify(c.before) !== JSON.stringify(c.after),
    );
    if (!changes.length) return { result, changes: [] };
    const outbox = [...workspace.outbox];
    if (state.user.mode === 'cloud') {
      outbox.push({
        id: uid(),
        changes: changes.map((c) => ({ table: c.table, id: c.id, value: c.after })),
      });
    }
    await persist({ ...workspace, data: tx.data, outbox });
    return { result, changes };
  });
  if (state.user?.mode === 'cloud' && output.changes.length) scheduleSync();
  return output;
}

export async function undoChanges(changes) {
  return transact((tx) => {
    for (const c of changes) {
      const current = tx.get(c.table, c.id) || null;
      if (JSON.stringify(current) !== JSON.stringify(c.after)) {
        throw new Error('This change can no longer be undone because some of the affected items were edited afterward.');
      }
    }
    for (const c of changes) {
      if (c.before == null) tx.delete(c.table, c.id);
      else tx.put(c.table, c.before);
    }
  });
}

// ---------- Authentication ----------

export function getLockConfig(user = state.user) {
  return user ? readLocal(`sane-lock:${userKey(user)}`, {}) || {} : {};
}
export function setLockConfig(config) {
  if (!state.user) return;
  writeLocal(`sane-lock:${userKey(state.user)}`, config);
  emit({});
}
export function lockApp() {
  const config = getLockConfig();
  if (state.user && (config.pinHash || config.credentialId)) emit({ locked: true });
}
export function unlockApp() {
  emit({ locked: false });
}

function stopCloud() {
  clearTimeout(timer);
  if (channel) {
    const sb = getSupabase();
    sb?.removeChannel(channel);
    channel = null;
  }
}

async function activate(user, { lock = false } = {}) {
  stopCloud();
  await queue;
  const key = userKey(user);
  let saved = await loadWorkspace(key);

  if (user.mode === 'local' && !saved) {
    saved = { data: createSeed({ owner: user }), outbox: [], revision: 0 };
    await saveWorkspace(key, saved);
  }
  if (saved) {
    const current = removeLegacyDemo(upgradeWorkspace(saved), user.mode === 'cloud');
    if (current !== saved) {
      saved = current;
      await saveWorkspace(key, saved);
    }
  }
  if (!saved) saved = { data: emptyData(), outbox: [], revision: 0, needsCloudInit: true };

  workspaceKey = key;
  workspace = saved;
  writeLocal('sane-session', user);
  const lockConfig = getLockConfig(user);
  emit({
    initialized: true,
    user,
    data: saved.data,
    pending: saved.outbox.length,
    syncStatus: user.mode === 'cloud' ? (navigator.onLine ? 'syncing' : 'offline') : 'local',
    syncError: '',
    lastSynced: null,
    locked: Boolean(lock && (lockConfig.pinHash || lockConfig.credentialId)),
  });

  if (user.mode === 'cloud') {
    const sb = getSupabase();
    if (sb) {
      channel = sb
        .channel(`sane-${user.id}-${uid()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'users', filter: `id=eq.${user.id}` },
          () => scheduleSync(50),
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') scheduleSync(50);
        });
    }
    syncNow();
  }
}

function cloudUser(u) {
  return {
    id: u.id,
    email: u.email,
    name: u.user_metadata?.name || u.email?.split('@')[0] || '',
    mode: 'cloud',
    project: getCloudConfig()?.url || '',
  };
}

export async function initialize() {
  try {
    // Clean previously saved sample data from every account on this device.
    await exclusive(async () => {
      for (const key of await getWorkspaceKeys()) {
        const saved = await loadWorkspace(key);
        const cleaned = removeLegacyDemo(saved, String(key).startsWith('cloud:'));
        if (cleaned !== saved) await saveWorkspace(key, cleaned);
      }
    });
    const session = readLocal('sane-session');
    if (session) {
      if (session.mode === 'local') {
        const accounts = await getAccounts();
        if (accounts.some((a) => a.id === session.id)) {
          await activate(session, { lock: true });
          return;
        }
      } else if (session.mode === 'cloud' && getSupabase() && await isAllowed(session.email)) {
        await activate(session, { lock: true });
        return;
      }
    }
    // Handle email confirmation / recovery links that establish a Supabase session.
    const sb = getSupabase();
    if (sb && navigator.onLine) {
      const { data } = await sb.auth.getSession();
      if (data.session?.user && await isAllowed(data.session.user.email)) {
        await activate(cloudUser(data.session.user));
        return;
      }
    }
  } catch (error) {
    console.error(error);
    emit({ syncError: error.message });
  }
  emit({ initialized: true });
}

function checkCredentials(email, password, creating = false) {
  if (!validEmail(email)) throw new Error('Enter a valid email address.');
  if (!password) throw new Error('Enter your password.');
  if (creating && (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))) {
    throw new Error('Use at least 8 characters, including a letter and a number.');
  }
}

export async function signUp({ name, email, password, mode }) {
  email = email.trim().toLowerCase();
  checkCredentials(email, password, true);
  if (!name.trim()) throw new Error('Enter your name.');
  if (mode === 'cloud') {
    const sb = getSupabase();
    if (!sb) throw new Error('Connect a Supabase project first.');
    await assertAllowed(email);
    const { data, error } = await sb.auth.signUp({
      email, password, options: { data: { name: name.trim() } },
    });
    if (error) throw error;
    if (!data.session) return { needsConfirmation: true };
    await activate(cloudUser(data.user));
    return {};
  }
  const accounts = await getAccounts();
  if (accounts.some((a) => a.email === email)) throw new Error('An account with this email already exists on this device.');
  const secret = await hashSecret(password);
  const account = { id: uid(), name: name.trim(), email, ...secret, createdAt: new Date().toISOString() };
  await saveAccount(account);
  await activate({ id: account.id, name: account.name, email, mode: 'local' });
  return {};
}

export async function signIn({ email, password, mode }) {
  email = email.trim().toLowerCase();
  checkCredentials(email, password);
  if (mode === 'cloud') {
    const sb = getSupabase();
    if (!sb) throw new Error('Connect a Supabase project first.');
    await assertAllowed(email);
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await activate(cloudUser(data.user));
    return;
  }

  const throttleKey = `sane-login-attempts:${email}`;
  const throttle = readLocal(throttleKey, { count: 0, until: 0 });
  if (throttle.until > Date.now()) {
    throw new Error(`Too many attempts. Try again in ${Math.ceil((throttle.until - Date.now()) / 1000)} seconds.`);
  }
  const account = (await getAccounts()).find((a) => a.email === email);
  const valid = account && (await hashSecret(password, account.salt)).hash === account.hash;
  if (!valid) {
    const count = throttle.count + 1;
    writeLocal(throttleKey, { count: count >= 5 ? 0 : count, until: count >= 5 ? Date.now() + 60000 : 0 });
    throw new Error('Email or password is incorrect.');
  }
  writeLocal(throttleKey, null);
  await activate({ id: account.id, name: account.name, email: account.email, mode: 'local' });
}

export async function verifyPassword(password) {
  const user = state.user;
  if (!user) return false;
  if (user.mode === 'local') {
    const account = (await getAccounts()).find((a) => a.id === user.id);
    return Boolean(account && (await hashSecret(password, account.salt)).hash === account.hash);
  }
  const sb = getSupabase();
  const { error } = await sb.auth.signInWithPassword({ email: user.email, password });
  if (error) {
    if (!navigator.onLine) throw new Error('Connect to the internet to verify your password, or use your PIN.');
    return false;
  }
  return true;
}

export async function changePassword(current, next) {
  const user = state.user;
  checkCredentials(user.email, next, true);
  if (!(await verifyPassword(current))) throw new Error('Your current password is incorrect.');
  if (user.mode === 'cloud') {
    const { error } = await getSupabase().auth.updateUser({ password: next });
    if (error) throw error;
  } else {
    const account = (await getAccounts()).find((a) => a.id === user.id);
    await saveAccount({ ...account, ...(await hashSecret(next)) });
  }
}

export async function resetPassword(email) {
  if (!validEmail(email)) throw new Error('Enter your email address first.');
  const sb = getSupabase();
  if (!sb) throw new Error('Password reset by email is available for cloud accounts.');
  if (!(await isAllowed(email))) return;
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
  if (error) throw error;
}

export async function signOut() {
  const user = state.user;
  stopCloud();
  await queue;
  if (user?.mode === 'cloud') {
    try { await getSupabase()?.auth.signOut({ scope: 'local' }); } catch (e) { console.warn(e); }
  }
  workspace = null;
  workspaceKey = null;
  writeLocal('sane-session', null);
  emit({
    user: null, data: emptyData(), pending: 0, locked: false,
    syncStatus: 'local', syncError: '', lastSynced: null,
  });
}

// ---------- Cloud synchronization ----------

function scheduleSync(delay = 250) {
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow(); }, delay);
}

/** Move changes the cloud database has no table for into a separate batch that can wait. */
export function splitBatch(batch, table) {
  const waiting = batch.changes.filter((c) => c.table === table);
  const ready = batch.changes.filter((c) => c.table !== table);
  return {
    ready: ready.length ? { id: uid(), changes: ready } : null,
    waiting: { id: ready.length ? uid() : batch.id, changes: waiting },
  };
}

async function rpc(name, args) {
  const sb = getSupabase();
  if (!sb) throw new Error('Cloud connection is not configured.');
  const { data, error } = await sb.rpc(name, args);
  if (error) throw new Error(error.message || 'Cloud synchronization failed.');
  return data;
}

export async function syncNow() {
  if (state.user?.mode !== 'cloud') return;
  if (syncing) {
    syncAgain = true;
    return syncing;
  }
  const key = workspaceKey;
  const user = state.user;

  const run = async () => {
    if (!navigator.onLine) {
      emit({ syncStatus: 'offline' });
      return;
    }
    emit({ syncStatus: 'syncing', syncError: '' });
    const waiting = new Set();
    try {
      // Push queued transactions in order. The server ignores duplicate operation IDs.
      while (workspaceKey === key) {
        const batch = workspace?.outbox.find((b) => !waiting.has(b.id));
        if (!batch) break;
        try {
          await rpc('sane_push', { p_operation: batch.id, p_changes: batch.changes, p_initialize: false });
        } catch (error) {
          // Only invoices wait for the database update; everything else keeps syncing.
          if (!/Unknown table: invoices/.test(error.message)) throw error;
          const split = splitBatch(batch, 'invoices');
          waiting.add(split.waiting.id);
          await exclusive(async () => {
            if (workspaceKey !== key) return;
            await refreshFromDisk();
            await persist({
              ...workspace,
              outbox: workspace.outbox.flatMap((b) => b.id === batch.id ? [split.ready, split.waiting].filter(Boolean) : [b]),
            });
          });
          continue;
        }
        await exclusive(async () => {
          if (workspaceKey !== key) return;
          await refreshFromDisk();
          await persist({ ...workspace, outbox: workspace.outbox.filter((b) => b.id !== batch.id) });
        });
      }

      const pull = async () => {
        let more = true;
        while (more && workspaceKey === key) {
          const page = await rpc('sane_pull', { p_since: workspace.revision || 0, p_limit: 200 });
          await exclusive(async () => {
            if (workspaceKey !== key) return;
            await refreshFromDisk();
            const data = { ...workspace.data };
            const pending = new Set();
            workspace.outbox.forEach((b) => b.changes.forEach((c) => pending.add(`${c.table}:${c.id}`)));
            for (const row of page.rows || []) {
              if (!pending.has(`${row.table}:${row.id}`)) {
                applyChange(data, row.table, row.id, row.deleted ? null : row.data);
              }
            }
            await persist({ ...workspace, data, revision: Number(page.revision ?? workspace.revision) });
          });
          more = Boolean(page.more);
        }
      };

      await pull();
      if (workspaceKey !== key) return;

      if (!workspace.data.settings.length && workspace.needsCloudInit) {
        const seed = createSeed({ owner: user });
        const changes = TABLES.flatMap((table) =>
          seed[table].map((value) => ({ table, id: value.id, value })),
        );
        await rpc('sane_push', { p_operation: uid(), p_changes: changes, p_initialize: true });
        await pull();
      }
      if (workspaceKey === key && workspace.needsCloudInit && workspace.data.settings.length) {
        await exclusive(async () => {
          if (workspaceKey !== key) return;
          await refreshFromDisk();
          await persist({ ...workspace, needsCloudInit: false });
        });
      }
      if (workspaceKey === key) {
        await exclusive(async () => {
          if (workspaceKey !== key) return;
          await refreshFromDisk();
          const cleaned = removeLegacyDemo(workspace, true);
          if (cleaned !== workspace) {
            await persist(cleaned);
            syncAgain = true;
          }
        });
      }
      if (waiting.size) {
        throw new Error('invoices need a database update. Run the latest supabase/schema.sql in the Supabase SQL Editor');
      }
      if (workspaceKey === key) emit({ syncStatus: 'synced', lastSynced: new Date().toISOString(), syncError: '' });
    } catch (error) {
      console.error('Sync error', error);
      if (workspaceKey === key) {
        emit({
          syncStatus: navigator.onLine ? 'error' : 'offline',
          syncError: error.message || 'Synchronization failed.',
        });
      }
    }
  };

  syncing = run();
  try {
    await syncing;
  } finally {
    syncing = null;
    if (syncAgain) {
      syncAgain = false;
      if (state.user?.mode === 'cloud') scheduleSync(100);
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => {
    if (state.user?.mode === 'cloud') emit({ syncStatus: 'offline' });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow();
  });
  setInterval(() => {
    if (state.user?.mode === 'cloud') syncNow();
  }, 30000);
}
