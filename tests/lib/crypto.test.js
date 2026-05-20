import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/crypto.js';

describe('hashPassword', () => {
  it('returns a base64 salt and hash', async () => {
    const { salt, hash } = await hashPassword('mypassword');
    expect(typeof salt).toBe('string');
    expect(typeof hash).toBe('string');
    expect(salt.length).toBeGreaterThan(0);
    expect(hash.length).toBeGreaterThan(0);
  });

  it('produces different salts on subsequent calls with the same password', async () => {
    const a = await hashPassword('same');
    const b = await hashPassword('same');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });
});

describe('verifyPassword', () => {
  it('returns true for the correct password', async () => {
    const { salt, hash } = await hashPassword('correct-horse-battery-staple');
    const ok = await verifyPassword('correct-horse-battery-staple', salt, hash);
    expect(ok).toBe(true);
  });

  it('returns false for an incorrect password', async () => {
    const { salt, hash } = await hashPassword('correct');
    const ok = await verifyPassword('wrong', salt, hash);
    expect(ok).toBe(false);
  });

  it('returns false if the salt does not match', async () => {
    const { hash } = await hashPassword('p');
    const { salt: otherSalt } = await hashPassword('p');
    const ok = await verifyPassword('p', otherSalt, hash);
    expect(ok).toBe(false);
  });
});
