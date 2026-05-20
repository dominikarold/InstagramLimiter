import { describe, it, expect } from 'vitest';
import {
  localDateKey,
  localMidnightAfter,
  getWeekDateKeys,
} from '../../src/lib/time.js';

describe('localDateKey', () => {
  it('returns YYYY-MM-DD for a given timestamp in local time', () => {
    const ts = new Date(2026, 4, 20, 14, 30, 0).getTime();
    expect(localDateKey(ts)).toBe('2026-05-20');
  });

  it('pads single-digit months and days with zeros', () => {
    const ts = new Date(2026, 0, 5, 8, 0, 0).getTime();
    expect(localDateKey(ts)).toBe('2026-01-05');
  });

  it('uses local midnight as the boundary (just before midnight = previous day)', () => {
    const ts = new Date(2026, 4, 20, 23, 59, 59).getTime();
    expect(localDateKey(ts)).toBe('2026-05-20');
  });
});

describe('localMidnightAfter', () => {
  it('returns the timestamp of the next local midnight after the given time', () => {
    const ts = new Date(2026, 4, 20, 14, 30, 0).getTime();
    const midnight = localMidnightAfter(ts);
    const d = new Date(midnight);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(4);
    expect(d.getDate()).toBe(21);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
  });

  it('rolls over month boundary', () => {
    const ts = new Date(2026, 4, 31, 22, 0, 0).getTime();
    const midnight = localMidnightAfter(ts);
    const d = new Date(midnight);
    expect(d.getMonth()).toBe(5);
    expect(d.getDate()).toBe(1);
  });
});

describe('getWeekDateKeys', () => {
  it('returns the 7 date keys ending with today, oldest first', () => {
    const today = new Date(2026, 4, 20, 12, 0, 0).getTime();
    const keys = getWeekDateKeys(today);
    expect(keys).toEqual([
      '2026-05-14',
      '2026-05-15',
      '2026-05-16',
      '2026-05-17',
      '2026-05-18',
      '2026-05-19',
      '2026-05-20',
    ]);
  });
});
