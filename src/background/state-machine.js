import { localDateKey, localMidnightAfter } from '../lib/time.js';
import {
  addSecondsToUsage,
  getCurrentSession,
  setCurrentSession,
} from '../lib/storage.js';

const MAX_SINGLE_SPAN_SECONDS = 30 * 60;

/**
 * True if the URL's hostname is instagram.com or a subdomain.
 */
export function isInstagramUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return u.hostname === 'instagram.com' || u.hostname.endsWith('.instagram.com');
  } catch {
    return false;
  }
}

/**
 * Add the elapsed time between startedAt and endedAt to the usage buckets,
 * splitting across midnight if needed.
 * Caps a single span at 30 minutes as a crash-recovery safeguard.
 */
export async function accumulateElapsed(startedAt, endedAt) {
  if (endedAt <= startedAt) return;
  const cappedEnd = Math.min(endedAt, startedAt + MAX_SINGLE_SPAN_SECONDS * 1000);
  const startKey = localDateKey(startedAt);
  const endKey = localDateKey(cappedEnd);

  if (startKey === endKey) {
    await addSecondsToUsage(startKey, (cappedEnd - startedAt) / 1000);
    return;
  }
  const midnight = localMidnightAfter(startedAt);
  await addSecondsToUsage(startKey, (midnight - startedAt) / 1000);
  await addSecondsToUsage(endKey, (cappedEnd - midnight) / 1000);
}

/**
 * Reconcile current foreground state with stored session.
 * @param {number} now - Unix ms (injected for testability; defaults to Date.now)
 */
export async function recomputeActiveState(now = Date.now()) {
  const window = await chrome.windows.getLastFocused({ populate: true });

  let isActive = false;
  let activeTabId = null;

  if (window && window.focused) {
    const activeTab = (window.tabs || []).find((t) => t.active);
    if (activeTab && isInstagramUrl(activeTab.url)) {
      isActive = true;
      activeTabId = activeTab.id;
    }
  }

  const session = await getCurrentSession();

  if (session && !isActive) {
    await accumulateElapsed(session.startedAt, now);
    await setCurrentSession(null);
  } else if (session && isActive && session.tabId !== activeTabId) {
    await setCurrentSession({ startedAt: session.startedAt, tabId: activeTabId });
  } else if (!session && isActive) {
    await setCurrentSession({ startedAt: now, tabId: activeTabId });
  }
}
