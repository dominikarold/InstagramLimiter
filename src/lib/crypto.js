const PBKDF2_ITERATIONS = 250000;
const HASH_BYTES = 32;
const SALT_BYTES = 16;

function bufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function base64ToBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveHash(password, saltBytes) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BYTES * 8
  );
  return new Uint8Array(bits);
}

/**
 * Hash a password with a fresh random salt.
 * @param {string} password
 * @returns {Promise<{salt: string, hash: string}>} base64-encoded
 */
export async function hashPassword(password) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hashBytes = await deriveHash(password, saltBytes);
  return {
    salt: bufferToBase64(saltBytes),
    hash: bufferToBase64(hashBytes),
  };
}

/**
 * Verify a candidate password against a stored salt+hash using constant-time compare.
 * @param {string} candidate
 * @param {string} saltB64
 * @param {string} hashB64
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(candidate, saltB64, hashB64) {
  const saltBytes = base64ToBuffer(saltB64);
  const expectedBytes = base64ToBuffer(hashB64);
  const candidateBytes = await deriveHash(candidate, saltBytes);

  if (candidateBytes.length !== expectedBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedBytes.length; i++) {
    diff |= candidateBytes[i] ^ expectedBytes[i];
  }
  return diff === 0;
}
