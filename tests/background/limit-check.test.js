import { describe, it, expect } from 'vitest';
import { checkLimitReached } from '../../src/background/limit-check.js';
import {
  setSettings,
  addSecondsToUsage,
  setActiveOverride,
  setCurrentSession,
  getCurrentSession,
} from '../../src/lib/storage.js';
import { localDateKey } from '../../src/lib/time.js';

describe('checkLimitReached', () => {
  it('sends show-block to all IG tabs when limit exceeded and no override', async () => {
    await setSettings({ dailyLimitMinutes: 1 });
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 120);

    chrome.tabs.query.mockResolvedValueOnce([
      { id: 1, url: 'https://instagram.com/' },
      { id: 2, url: 'https://www.instagram.com/reels/' },
    ]);

    await checkLimitReached();

    expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(2);
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, { type: 'show-block' });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(2, { type: 'show-block' });
  });

  it('clears the current session when blocking', async () => {
    await setSettings({ dailyLimitMinutes: 1 });
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 120);
    await setCurrentSession({ startedAt: Date.now(), tabId: 1 });
    chrome.tabs.query.mockResolvedValueOnce([{ id: 1, url: 'https://instagram.com/' }]);

    await checkLimitReached();
    expect(await getCurrentSession()).toBe(null);
  });

  it('does NOT block when override is active and not expired', async () => {
    await setSettings({ dailyLimitMinutes: 1 });
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 120);
    await setActiveOverride({ expiresAt: Date.now() + 60000 });

    chrome.tabs.query.mockResolvedValueOnce([{ id: 1, url: 'https://instagram.com/' }]);

    await checkLimitReached();
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('does block when override is expired', async () => {
    await setSettings({ dailyLimitMinutes: 1 });
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 120);
    await setActiveOverride({ expiresAt: Date.now() - 1000 });

    chrome.tabs.query.mockResolvedValueOnce([{ id: 1, url: 'https://instagram.com/' }]);

    await checkLimitReached();
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, { type: 'show-block' });
  });

  it('does NOT block when usage is below limit', async () => {
    await setSettings({ dailyLimitMinutes: 10 });
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 60);

    chrome.tabs.query.mockResolvedValueOnce([{ id: 1, url: 'https://instagram.com/' }]);

    await checkLimitReached();
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('does NOT block when dailyLimitMinutes is 0 (onboarding incomplete)', async () => {
    await setSettings({ dailyLimitMinutes: 0 });
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 1000);

    chrome.tabs.query.mockResolvedValueOnce([{ id: 1, url: 'https://instagram.com/' }]);

    await checkLimitReached();
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });
});
