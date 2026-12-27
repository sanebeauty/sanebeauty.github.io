import { useSyncExternalStore } from 'react';
import { readLocal, writeLocal } from './storage.js';

let mode = readLocal('sane-theme', 'light');
const listeners = new Set();

export function setThemeMode(next) {
  mode = next;
  writeLocal('sane-theme', next);
  listeners.forEach((l) => l());
}
export function useThemeMode() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => mode,
  );
}

let installPrompt = null;
const installListeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    installListeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installListeners.forEach((l) => l());
  });
}
export function useInstallPrompt() {
  return useSyncExternalStore(
    (l) => { installListeners.add(l); return () => installListeners.delete(l); },
    () => installPrompt,
  );
}
export async function installApp() {
  if (!installPrompt) return false;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installListeners.forEach((l) => l());
  return true;
}
