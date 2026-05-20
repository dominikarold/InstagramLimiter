/**
 * Format a timestamp as a local-date key in YYYY-MM-DD form.
 * @param {number} ts - Unix milliseconds
 * @returns {string}
 */
export function localDateKey(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns the timestamp of the next local midnight strictly after `ts`.
 * @param {number} ts
 * @returns {number}
 */
export function localMidnightAfter(ts) {
  const d = new Date(ts);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/**
 * Returns the 7 date keys ending with the day containing `ts`, oldest first.
 * @param {number} ts
 * @returns {string[]}
 */
export function getWeekDateKeys(ts) {
  const keys = [];
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 0; i--) {
    const past = new Date(d);
    past.setDate(d.getDate() - i);
    keys.push(localDateKey(past.getTime()));
  }
  return keys;
}
