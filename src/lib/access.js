// Only these people can create an account or sign in from the app.
// Each entry is the SHA-256 hash of a lowercase email address, so addresses
// are not published in this public repository. To generate one:
//   printf 'name@example.com' | sha256sum
const ALLOWED = [
  '79dc9b6cc3c4a16e95519b77878c7dd1af74b849dd0d4a532a2fd1161e95581e',
  '1273416d7995b867f68e1f4fd8e80ef9b001ed69bba08f57818a10586fc0eec8',
];

export async function isAllowed(email) {
  const bytes = new TextEncoder().encode((email || '').trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return ALLOWED.includes(hash);
}

export async function assertAllowed(email) {
  if (!(await isAllowed(email))) throw new Error('This email does not have access. Ask the salon owner for access.');
}
