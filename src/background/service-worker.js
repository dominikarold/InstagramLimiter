import { recomputeActiveState } from './state-machine.js';
import { checkLimitReached } from './limit-check.js';
import { grantOverride, checkOverrideExpired } from './override.js';
import {
  isOnboardingComplete,
  getSettings,
  cleanupOldUsage,
} from '../lib/storage.js';
import { verifyPassword } from '../lib/crypto.js';

const ALARM_NAME = 'instagram-limiter-tick';

async function tick() {
  const now = Date.now();
  await checkOverrideExpired(now);
  await recomputeActiveState(now);
  await checkLimitReached(now);
  await cleanupOldUsage(now);
}

// Event listeners
chrome.tabs.onActivated.addListener(() =>
  recomputeActiveState().then(checkLimitReached)
);
chrome.tabs.onUpdated.addListener((_, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    recomputeActiveState().then(checkLimitReached);
  }
});
chrome.tabs.onRemoved.addListener(() => recomputeActiveState());
chrome.windows.onFocusChanged.addListener(() =>
  recomputeActiveState().then(checkLimitReached)
);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) tick();
});

chrome.runtime.onInstalled.addListener(async () => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  if (!(await isOnboardingComplete())) {
    await chrome.tabs.create({
      url: chrome.runtime.getURL('onboarding/onboarding.html'),
    });
  }
});

if (chrome.runtime.onStartup && chrome.runtime.onStartup.addListener) {
  chrome.runtime.onStartup.addListener(() => {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  });
}

// Re-register alarm defensively on every worker start
chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg && msg.type === 'verify-password') {
      const settings = await getSettings();
      if (!settings.passwordHash || !settings.passwordSalt) {
        sendResponse({ ok: false, reason: 'no-password-set' });
        return;
      }
      const ok = await verifyPassword(
        msg.password,
        settings.passwordSalt,
        settings.passwordHash
      );
      if (ok) {
        await grantOverride(sender.tab?.id ?? -1);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, reason: 'wrong-password' });
      }
      return;
    }

    if (msg && msg.type === 'recompute') {
      await tick();
      sendResponse({ ok: true });
      return;
    }
  })();
  return true;
});
