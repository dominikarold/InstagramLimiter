import { localDateKey } from './time.js';

const DEFAULT_SETTINGS = {
  dailyLimitMinutes: 0,
  overrideDelaySeconds: 30,
  overrideDurationMinutes: 10,
  passwordHash: null,
  passwordSalt: null,
};

const RETENTION_DAYS = 14;

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

export async function setSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ settings: next });
}

export async function getUsage(dateKey) {
  const { usage } = await chrome.storage.local.get('usage');
  const entry = (usage || {})[dateKey];
  return entry ? { ...entry } : { secondsUsed: 0, overrideCount: 0 };
}

export async function addSecondsToUsage(dateKey, seconds) {
  const { usage } = await chrome.storage.local.get('usage');
  const next = { ...(usage || {}) };
  const prev = next[dateKey] || { secondsUsed: 0, overrideCount: 0 };
  next[dateKey] = {
    secondsUsed: prev.secondsUsed + seconds,
    overrideCount: prev.overrideCount,
  };
  await chrome.storage.local.set({ usage: next });
}

export async function incrementOverrideCount(dateKey) {
  const { usage } = await chrome.storage.local.get('usage');
  const next = { ...(usage || {}) };
  const prev = next[dateKey] || { secondsUsed: 0, overrideCount: 0 };
  next[dateKey] = {
    secondsUsed: prev.secondsUsed,
    overrideCount: prev.overrideCount + 1,
  };
  await chrome.storage.local.set({ usage: next });
}

export async function getActiveOverride() {
  const { activeOverride } = await chrome.storage.local.get('activeOverride');
  return activeOverride || null;
}

export async function setActiveOverride(value) {
  await chrome.storage.local.set({ activeOverride: value });
}

export async function getCurrentSession() {
  const { currentSession } = await chrome.storage.local.get('currentSession');
  return currentSession || null;
}

export async function setCurrentSession(value) {
  await chrome.storage.local.set({ currentSession: value });
}

export async function isOnboardingComplete() {
  const { onboardingComplete } = await chrome.storage.local.get('onboardingComplete');
  return onboardingComplete === true;
}

export async function markOnboardingComplete() {
  await chrome.storage.local.set({ onboardingComplete: true });
}

/**
 * Remove usage entries older than RETENTION_DAYS from `now`.
 * @param {number} now - Unix ms
 */
export async function cleanupOldUsage(now) {
  const { usage } = await chrome.storage.local.get('usage');
  if (!usage) return;
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
  const cutoffKey = localDateKey(cutoff.getTime());

  const kept = {};
  for (const key of Object.keys(usage)) {
    if (key >= cutoffKey) kept[key] = usage[key];
  }
  await chrome.storage.local.set({ usage: kept });
}

export async function resetAllData() {
  await chrome.storage.local.clear();
}
