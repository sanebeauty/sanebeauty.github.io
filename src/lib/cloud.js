import { createClient } from '@supabase/supabase-js';
import { readLocal, writeLocal } from './storage.js';

let client = null;
let clientKey = '';

export function getCloudConfig() {
  const saved = readLocal('sane-cloud-config');
  if (saved?.url && saved?.anonKey) return saved;
  const env = import.meta.env || {};
  if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
    return { url: env.VITE_SUPABASE_URL, anonKey: env.VITE_SUPABASE_ANON_KEY };
  }
  return null;
}

export function setCloudConfig(config) {
  if (config) {
    let url;
    try { url = new URL(config.url.trim()); } catch { throw new Error('Enter a valid Supabase project URL.'); }
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
      throw new Error('The Supabase URL must use HTTPS.');
    }
    const key = config.anonKey.trim();
    if (!key) throw new Error('Enter your Supabase publishable or anon key.');
    if (key.startsWith('sb_secret_')) throw new Error('Use the public publishable key. Secret keys must never be used in the browser.');
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role === 'service_role') throw new Error('SERVICE_ROLE');
    } catch (e) {
      if (e.message === 'SERVICE_ROLE') throw new Error('Use the public anon key. Service role keys must never be used in the browser.');
    }
    writeLocal('sane-cloud-config', { url: url.origin, anonKey: key });
  } else {
    writeLocal('sane-cloud-config', null);
  }
  if (client) {
    client.removeAllChannels();
    client = null;
    clientKey = '';
  }
}

export function getSupabase() {
  const config = getCloudConfig();
  if (!config) return null;
  const key = `${config.url}|${config.anonKey}`;
  if (!client || clientKey !== key) {
    client = createClient(config.url, config.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    clientKey = key;
  }
  return client;
}
