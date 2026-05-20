import { describe, it, expect } from 'vitest';
import { grantOverride, checkOverrideExpired } from '../../src/background/override.js';
import {
  setSettings,
  getActiveOverride,
  setActiveOverride,
  getCurrentSession,
  getUsage,
} from '../../src/lib/storage.js';
import { localDateKey } from '../../src/lib/time.js';

describe('grantOverride', () => {
  it('sets activeOverride.expiresAt to now + overrideDurationMinutes*60*1000', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    const now = 1_000_000;
    await grantOverride(7, now);
    const o = await getActiveOverride();
    expect(o.expiresAt).toBe(now + 10 * 60 * 1000);
  });

  it('increments overrideCount for today', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    const now = Date.now();
    await grantOverride(7, now);
    await grantOverride(7, now);
    const today = localDateKey(now);
    expect((await getUsage(today)).overrideCount).toBe(2);
  });

  it('restarts the current session at the override time on the given tab', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    const now = 1_000_000;
    await grantOverride(99, now);
    const s = await getCurrentSession();
    expect(s).toEqual({ startedAt: now, tabId: 99 });
  });

  it('broadcasts override-granted to all IG tabs', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    chrome.tabs.query.mockResolvedValueOnce([
      { id: 1, url: 'https://instagram.com/' },
      { id: 2, url: 'https://www.instagram.com/' },
    ]);
    await grantOverride(1, Date.now());
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, { type: 'override-granted' });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(2, { type: 'override-granted' });
  });
});

describe('checkOverrideExpired', () => {
  it('clears activeOverride when expiresAt has passed', async () => {
    const now = 2_000_000;
    await setActiveOverride({ expiresAt: 1_000_000 });
    await checkOverrideExpired(now);
    expect(await getActiveOverride()).toBe(null);
  });

  it('keeps activeOverride when expiresAt is in the future', async () => {
    const now = 1_000_000;
    await setActiveOverride({ expiresAt: 2_000_000 });
    await checkOverrideExpired(now);
    expect((await getActiveOverride()).expiresAt).toBe(2_000_000);
  });

  it('is a no-op when no active override is set', async () => {
    await checkOverrideExpired(Date.now());
    expect(await getActiveOverride()).toBe(null);
  });
});
