import { describe, it, expect } from 'vitest';
import {
  getSettings,
  setSettings,
  getUsage,
  addSecondsToUsage,
  incrementOverrideCount,
  getActiveOverride,
  setActiveOverride,
  getCurrentSession,
  setCurrentSession,
  isOnboardingComplete,
  markOnboardingComplete,
  cleanupOldUsage,
  resetAllData,
} from '../../src/lib/storage.js';

describe('settings', () => {
  it('returns null-ish defaults when no settings stored', async () => {
    const s = await getSettings();
    expect(s.dailyLimitMinutes).toBe(0);
    expect(s.overrideDelaySeconds).toBe(30);
    expect(s.overrideDurationMinutes).toBe(10);
    expect(s.passwordHash).toBe(null);
    expect(s.passwordSalt).toBe(null);
  });

  it('stores and retrieves settings', async () => {
    await setSettings({
      dailyLimitMinutes: 30,
      passwordHash: 'h',
      passwordSalt: 's',
    });
    const s = await getSettings();
    expect(s.dailyLimitMinutes).toBe(30);
    expect(s.passwordHash).toBe('h');
    expect(s.passwordSalt).toBe('s');
    expect(s.overrideDelaySeconds).toBe(30);
  });
});

describe('usage', () => {
  it('returns 0 used seconds and 0 override count for an unknown date', async () => {
    const u = await getUsage('2026-05-20');
    expect(u.secondsUsed).toBe(0);
    expect(u.overrideCount).toBe(0);
  });

  it('addSecondsToUsage accumulates', async () => {
    await addSecondsToUsage('2026-05-20', 100);
    await addSecondsToUsage('2026-05-20', 50.5);
    const u = await getUsage('2026-05-20');
    expect(u.secondsUsed).toBe(150.5);
  });

  it('incrementOverrideCount increments by 1', async () => {
    await incrementOverrideCount('2026-05-20');
    await incrementOverrideCount('2026-05-20');
    const u = await getUsage('2026-05-20');
    expect(u.overrideCount).toBe(2);
  });
});

describe('activeOverride', () => {
  it('returns null when none set', async () => {
    expect(await getActiveOverride()).toBe(null);
  });

  it('stores and clears active override', async () => {
    await setActiveOverride({ expiresAt: 1234567890 });
    expect((await getActiveOverride()).expiresAt).toBe(1234567890);
    await setActiveOverride(null);
    expect(await getActiveOverride()).toBe(null);
  });
});

describe('currentSession', () => {
  it('returns null when none set', async () => {
    expect(await getCurrentSession()).toBe(null);
  });

  it('stores and clears current session', async () => {
    await setCurrentSession({ startedAt: 100, tabId: 5 });
    const s = await getCurrentSession();
    expect(s.startedAt).toBe(100);
    expect(s.tabId).toBe(5);
    await setCurrentSession(null);
    expect(await getCurrentSession()).toBe(null);
  });
});

describe('onboarding', () => {
  it('isOnboardingComplete defaults to false', async () => {
    expect(await isOnboardingComplete()).toBe(false);
  });

  it('markOnboardingComplete flips the flag', async () => {
    await markOnboardingComplete();
    expect(await isOnboardingComplete()).toBe(true);
  });
});

describe('cleanupOldUsage', () => {
  it('removes usage keys older than 14 days', async () => {
    const now = new Date(2026, 4, 20, 12, 0, 0).getTime();
    await addSecondsToUsage('2026-05-20', 10);
    await addSecondsToUsage('2026-05-06', 10);
    await addSecondsToUsage('2026-05-05', 10);
    await addSecondsToUsage('2026-04-01', 10);

    await cleanupOldUsage(now);

    expect((await getUsage('2026-05-20')).secondsUsed).toBe(10);
    expect((await getUsage('2026-05-06')).secondsUsed).toBe(10);
    expect((await getUsage('2026-05-05')).secondsUsed).toBe(0);
    expect((await getUsage('2026-04-01')).secondsUsed).toBe(0);
  });
});

describe('resetAllData', () => {
  it('clears everything', async () => {
    await setSettings({ dailyLimitMinutes: 30 });
    await addSecondsToUsage('2026-05-20', 100);
    await markOnboardingComplete();
    await resetAllData();
    expect(await isOnboardingComplete()).toBe(false);
    expect((await getUsage('2026-05-20')).secondsUsed).toBe(0);
    expect((await getSettings()).dailyLimitMinutes).toBe(0);
  });
});
