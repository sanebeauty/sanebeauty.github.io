import { getLockConfig, setLockConfig, getState } from './store.js';
import { hashSecret, bytesToBase64, base64ToBytes } from './utils.js';
import { readLocal, writeLocal } from './storage.js';

export async function savePin(pin) {
  if (!/^\d{4}$/.test(pin)) throw new Error('Enter a PIN containing exactly 4 digits.');
  const secret = await hashSecret(pin);
  setLockConfig({ ...getLockConfig(), pinHash: secret.hash, pinSalt: secret.salt });
  writeLocal('sane-pin-attempts', null);
}

export function removePin() {
  const config = { ...getLockConfig() };
  delete config.pinHash;
  delete config.pinSalt;
  setLockConfig(config);
}

export async function verifyPin(pin) {
  const config = getLockConfig();
  const attempts = readLocal('sane-pin-attempts', { count: 0 }) || { count: 0 };
  if (attempts.count >= 5) throw new Error('Too many incorrect attempts. Sign in with your password.');
  if (!config.pinHash) return false;
  const { hash } = await hashSecret(pin, config.pinSalt);
  if (hash === config.pinHash) {
    writeLocal('sane-pin-attempts', null);
    return true;
  }
  writeLocal('sane-pin-attempts', { count: attempts.count + 1 });
  return false;
}

export function pinBlocked() {
  return (readLocal('sane-pin-attempts', { count: 0 })?.count || 0) >= 5;
}
export function clearPinAttempts() {
  writeLocal('sane-pin-attempts', null);
}

export async function biometricsAvailable() {
  try {
    return Boolean(
      window.isSecureContext &&
      window.PublicKeyCredential &&
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(),
    );
  } catch {
    return false;
  }
}

// Device-local quick unlock using the platform authenticator (Face ID, Touch ID,
// fingerprint, or Windows Hello). The account password remains the primary login.
export async function enableBiometrics() {
  if (!(await biometricsAvailable())) {
    throw new Error('Biometric unlock is not available in this browser. Use HTTPS and a device with Face ID or fingerprint unlock.');
  }
  const user = getState().user;
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Sané Beauty', id: window.location.hostname },
      user: {
        id: new TextEncoder().encode(user.id).slice(0, 64),
        name: user.email,
        displayName: user.name || user.email,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  });
  if (!credential) throw new Error('Biometric setup was cancelled.');
  setLockConfig({ ...getLockConfig(), credentialId: bytesToBase64(credential.rawId) });
}

export function disableBiometrics() {
  const config = { ...getLockConfig() };
  delete config.credentialId;
  setLockConfig(config);
}

export async function verifyBiometrics() {
  const config = getLockConfig();
  if (!config.credentialId) throw new Error('Biometric unlock is not set up.');
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: base64ToBytes(config.credentialId), transports: ['internal'] }],
      userVerification: 'required',
      rpId: window.location.hostname,
      timeout: 60000,
    },
  });
  if (!assertion || bytesToBase64(assertion.rawId) !== config.credentialId) {
    throw new Error('Biometric verification failed.');
  }
  const authData = new Uint8Array(assertion.response.authenticatorData);
  // Flags byte: bit 0 = user present, bit 2 = user verified.
  if (authData.length < 37 || !(authData[32] & 0x04)) {
    throw new Error('Your device did not verify your identity.');
  }
  return true;
}
