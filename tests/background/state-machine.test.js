import { describe, it, expect } from 'vitest';
import {
  isInstagramUrl,
  accumulateElapsed,
  recomputeActiveState,
} from '../../src/background/state-machine.js';
import {
  getUsage,
  getCurrentSession,
  setCurrentSession,
} from '../../src/lib/storage.js';

describe('isInstagramUrl', () => {
  it('matches instagram.com root', () => {
    expect(isInstagramUrl('https://instagram.com/')).toBe(true);
  });

  it('matches www.instagram.com', () => {
    expect(isInstagramUrl('https://www.instagram.com/feed/')).toBe(true);
  });

  it('matches help.instagram.com', () => {
    expect(isInstagramUrl('https://help.instagram.com/')).toBe(true);
  });

  it('does not match unrelated domains', () => {
    expect(isInstagramUrl('https://example.com/instagram.com')).toBe(false);
    expect(isInstagramUrl('https://instagramfake.com/')).toBe(false);
    expect(isInstagramUrl('https://facebook.com/')).toBe(false);
  });

  it('returns false for empty/undefined/non-http urls', () => {
    expect(isInstagramUrl(undefined)).toBe(false);
    expect(isInstagramUrl('')).toBe(false);
    expect(isInstagramUrl('about:blank')).toBe(false);
    expect(isInstagramUrl('chrome://extensions/')).toBe(false);
  });
});

describe('accumulateElapsed', () => {
  it('adds elapsed seconds to today when start and end are same day', async () => {
    const start = new Date(2026, 4, 20, 10, 0, 0).getTime();
    const end = new Date(2026, 4, 20, 10, 5, 30).getTime();
    await accumulateElapsed(start, end);
    const u = await getUsage('2026-05-20');
    expect(u.secondsUsed).toBeCloseTo(330, 1);
  });

  it('splits across midnight into two date keys', async () => {
    const start = new Date(2026, 4, 20, 23, 59, 30).getTime();
    const end = new Date(2026, 4, 21, 0, 0, 30).getTime();
    await accumulateElapsed(start, end);
    expect((await getUsage('2026-05-20')).secondsUsed).toBeCloseTo(30, 1);
    expect((await getUsage('2026-05-21')).secondsUsed).toBeCloseTo(30, 1);
  });

  it('caps a single elapsed span at 30 minutes (crash recovery safety)', async () => {
    const start = new Date(2026, 4, 20, 10, 0, 0).getTime();
    const end = new Date(2026, 4, 20, 12, 0, 0).getTime();
    await accumulateElapsed(start, end);
    const u = await getUsage('2026-05-20');
    expect(u.secondsUsed).toBe(30 * 60);
  });

  it('does nothing if end <= start', async () => {
    const t = Date.now();
    await accumulateElapsed(t, t);
    await accumulateElapsed(t + 1000, t);
    const u = await getUsage(new Date(t).toISOString().slice(0, 10));
    expect(u.secondsUsed).toBe(0);
  });
});

describe('recomputeActiveState', () => {
  function mockFocusedIgTab(tabId, url = 'https://instagram.com/') {
    chrome.windows.getLastFocused.mockResolvedValueOnce({
      focused: true,
      tabs: [{ id: tabId, active: true, url }],
    });
  }

  function mockFocusedNonIgTab(tabId, url = 'https://example.com/') {
    chrome.windows.getLastFocused.mockResolvedValueOnce({
      focused: true,
      tabs: [{ id: tabId, active: true, url }],
    });
  }

  function mockUnfocused() {
    chrome.windows.getLastFocused.mockResolvedValueOnce({
      focused: false,
      tabs: [],
    });
  }

  it('inactive -> active: starts session', async () => {
    mockFocusedIgTab(42);
    await recomputeActiveState(1000);
    const s = await getCurrentSession();
    expect(s).toEqual({ startedAt: 1000, tabId: 42 });
  });

  it('active -> inactive: accumulates and clears session', async () => {
    await setCurrentSession({ startedAt: 0, tabId: 42 });
    mockUnfocused();
    await recomputeActiveState(5000);
    expect(await getCurrentSession()).toBe(null);
  });

  it('active -> active same tab: no change to startedAt', async () => {
    await setCurrentSession({ startedAt: 1000, tabId: 42 });
    mockFocusedIgTab(42);
    await recomputeActiveState(5000);
    const s = await getCurrentSession();
    expect(s.startedAt).toBe(1000);
    expect(s.tabId).toBe(42);
  });

  it('active -> active different tab (still IG): updates tabId, keeps startedAt', async () => {
    await setCurrentSession({ startedAt: 1000, tabId: 42 });
    mockFocusedIgTab(99);
    await recomputeActiveState(5000);
    const s = await getCurrentSession();
    expect(s.startedAt).toBe(1000);
    expect(s.tabId).toBe(99);
  });

  it('inactive -> inactive: no session created', async () => {
    mockFocusedNonIgTab(42);
    await recomputeActiveState(1000);
    expect(await getCurrentSession()).toBe(null);
  });

  it('unfocused window counts as inactive even if active tab is IG', async () => {
    chrome.windows.getLastFocused.mockResolvedValueOnce({
      focused: false,
      tabs: [{ id: 42, active: true, url: 'https://instagram.com/' }],
    });
    await recomputeActiveState(1000);
    expect(await getCurrentSession()).toBe(null);
  });
});
