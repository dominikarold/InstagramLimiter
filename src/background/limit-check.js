import {
  getSettings,
  getUsage,
  getActiveOverride,
  setCurrentSession,
} from '../lib/storage.js';
import { localDateKey } from '../lib/time.js';

/**
 * If today's usage has reached the limit and no override is active,
 * broadcast "show-block" to all instagram.com tabs and clear the session.
 */
export async function checkLimitReached(now = Date.now()) {
  const settings = await getSettings();
  if (!settings.dailyLimitMinutes || settings.dailyLimitMinutes <= 0) return;

  const limitSeconds = settings.dailyLimitMinutes * 60;
  const today = localDateKey(now);
  const usage = await getUsage(today);
  if (usage.secondsUsed < limitSeconds) return;

  const override = await getActiveOverride();
  if (override && override.expiresAt > now) return;

  const tabs = await chrome.tabs.query({ url: '*://*.instagram.com/*' });
  for (const tab of tabs) {
    await chrome.tabs.sendMessage(tab.id, { type: 'show-block' });
  }
  await setCurrentSession(null);
}
