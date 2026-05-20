import {
  getSettings,
  setActiveOverride,
  getActiveOverride,
  incrementOverrideCount,
  setCurrentSession,
} from '../lib/storage.js';
import { localDateKey } from '../lib/time.js';

/**
 * Grant an override: extend access for overrideDurationMinutes, restart the
 * session, increment today's overrideCount, and broadcast to all IG tabs.
 * @param {number} tabId - The tab where the user verified the password.
 * @param {number} now - Unix ms (injected for testability)
 */
export async function grantOverride(tabId, now = Date.now()) {
  const settings = await getSettings();
  const durationMs = settings.overrideDurationMinutes * 60 * 1000;
  const today = localDateKey(now);

  await setActiveOverride({ expiresAt: now + durationMs });
  await incrementOverrideCount(today);
  await setCurrentSession({ startedAt: now, tabId });

  const tabs = await chrome.tabs.query({ url: '*://*.instagram.com/*' });
  for (const tab of tabs) {
    await chrome.tabs.sendMessage(tab.id, { type: 'override-granted' });
  }
}

/**
 * Clear activeOverride if it has expired. Block re-trigger happens via
 * checkLimitReached on the same tick.
 */
export async function checkOverrideExpired(now = Date.now()) {
  const override = await getActiveOverride();
  if (override && override.expiresAt <= now) {
    await setActiveOverride(null);
  }
}
