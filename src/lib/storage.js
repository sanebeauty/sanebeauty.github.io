import { openDB } from 'idb';

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = openDB('sane-beauty', 1, {
      upgrade(database) {
        database.createObjectStore('workspaces');
        database.createObjectStore('accounts', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export async function loadWorkspace(key) {
  return (await db()).get('workspaces', key);
}
export async function saveWorkspace(key, value) {
  return (await db()).put('workspaces', value, key);
}
export async function getWorkspaceKeys() {
  return (await db()).getAllKeys('workspaces');
}
export async function deleteWorkspace(key) {
  return (await db()).delete('workspaces', key);
}
export async function getAccounts() {
  return (await db()).getAll('accounts');
}
export async function saveAccount(account) {
  return (await db()).put('accounts', account);
}
export async function deleteAccount(id) {
  return (await db()).delete('accounts', id);
}

export function readLocal(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}
export function writeLocal(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn('Could not save local preference', error);
  }
}
