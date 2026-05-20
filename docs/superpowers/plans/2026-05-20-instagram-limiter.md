# Instagram Limiter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Chrome MV3 Extension bauen, die instagram.com pro Tag auf eine vom User festgelegte Minutenzahl limitiert, mit zweistufigem Override (30s Countdown + Passwort, 10 Min Freischaltung).

**Architecture:** Service Worker mit Tab-Fokus-Tracking via `chrome.tabs`/`chrome.windows`-Events; Zeit wird in `chrome.storage.local` mit Datum-Keys persistiert; bei Limit-Überschreitung sendet der Worker eine Message an alle IG-Tabs, ein Content Script blendet ein Fullscreen-Overlay ein.

**Tech Stack:** Plain ES Modules (kein Bundler), Chrome Extension Manifest V3, Vitest für Tests, `crypto.subtle` für PBKDF2-Passwort-Hashing.

**Spec:** `docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md`

---

## File Structure

Alle Pfade relativ zum Projekt-Root `C:\Users\Dominik\Documents\Privat\Projekte\InstagramLimiter`.

**Production (in `src/`):**
- `src/manifest.json` — MV3 Manifest, Permissions, Entry Points
- `src/background/service-worker.js` — State Machine, Event Handler, 30s-Tick
- `src/content/overlay.js` — Block-Overlay-Logik (Countdown, Passwort-UI, MutationObserver)
- `src/content/overlay.css` — Overlay-Styling
- `src/popup/popup.html` + `popup.js` + `popup.css` — Stats-Anzeige
- `src/options/options.html` + `options.js` + `options.css` — Settings + Passwort-Reset
- `src/onboarding/onboarding.html` + `onboarding.js` + `onboarding.css` — First-Run-Setup
- `src/lib/time.js` — Datum/Zeit-Helpers (keine Abhängigkeiten)
- `src/lib/crypto.js` — PBKDF2-Hash + Const-Time-Verify
- `src/lib/storage.js` — Wrapper über `chrome.storage.local`
- `src/assets/icon-16.png`, `icon-48.png`, `icon-128.png`

**Tests (in `tests/`):**
- `tests/lib/time.test.js`
- `tests/lib/crypto.test.js`
- `tests/lib/storage.test.js`
- `tests/background/state-machine.test.js`
- `tests/background/limit-check.test.js`
- `tests/background/override.test.js`

**Tooling:**
- `package.json` — Dependencies + Scripts
- `vitest.config.js`
- `.eslintrc.json`
- `tests/setup.js` — Chrome API Mocks
- `README.md` — Installation + Usage
- `docs/MANUAL-TEST.md` — Smoke-Test-Checkliste

**Warum diese Struktur:**
- `src/` trennt Extension-Code von Tests und Tooling — beim Laden als Unpacked Extension lädt man genau diesen Ordner
- Jede UI-Surface (popup, options, onboarding) hat ihren eigenen Ordner mit HTML/JS/CSS — klar getrennte Aufgaben
- `lib/` ist pure-functions/wrapper, leicht in Isolation testbar
- `background/` und `content/` sind die einzigen "stateful" Stellen

---

## Task 1: Projekt-Initialisierung & Tooling

**Files:**
- Create: `package.json`
- Create: `vitest.config.js`
- Create: `.eslintrc.json`
- Create: `tests/setup.js`
- Create: `.gitignore`

- [ ] **Step 1: Git-Repo initialisieren**

```bash
cd "C:\Users\Dominik\Documents\Privat\Projekte\InstagramLimiter"
git init
git branch -M main
```

- [ ] **Step 2: `.gitignore` schreiben**

Datei `.gitignore`:

```
node_modules/
coverage/
*.log
.DS_Store
.vscode/
.idea/
```

- [ ] **Step 3: `package.json` schreiben**

Datei `package.json`:

```json
{
  "name": "instagram-limiter",
  "version": "0.1.0",
  "description": "Chrome MV3 extension that enforces a daily time limit on instagram.com.",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src tests"
  },
  "devDependencies": {
    "vitest": "^1.6.0",
    "eslint": "^8.57.0",
    "eslint-plugin-no-unsanitized": "^4.0.2"
  }
}
```

- [ ] **Step 4: `vitest.config.js` schreiben**

Datei `vitest.config.js`:

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.js'],
  },
});
```

- [ ] **Step 5: `tests/setup.js` schreiben (Chrome API Mock)**

Datei `tests/setup.js`:

```js
import { vi } from 'vitest';

// In-memory storage backing
let storageBacking = {};

globalThis.chrome = {
  storage: {
    local: {
      get: vi.fn(async (keys) => {
        if (keys === null || keys === undefined) {
          return { ...storageBacking };
        }
        if (typeof keys === 'string') {
          return { [keys]: storageBacking[keys] };
        }
        if (Array.isArray(keys)) {
          const out = {};
          for (const k of keys) out[k] = storageBacking[k];
          return out;
        }
        // object with defaults
        const out = {};
        for (const k of Object.keys(keys)) {
          out[k] = storageBacking[k] !== undefined ? storageBacking[k] : keys[k];
        }
        return out;
      }),
      set: vi.fn(async (obj) => {
        Object.assign(storageBacking, obj);
      }),
      remove: vi.fn(async (keys) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        for (const k of arr) delete storageBacking[k];
      }),
      clear: vi.fn(async () => {
        storageBacking = {};
      }),
    },
  },
  tabs: {
    query: vi.fn(async () => []),
    sendMessage: vi.fn(async () => {}),
    onActivated: { addListener: vi.fn() },
    onUpdated: { addListener: vi.fn() },
    onRemoved: { addListener: vi.fn() },
  },
  windows: {
    WINDOW_ID_NONE: -1,
    getLastFocused: vi.fn(async () => ({ focused: false, tabs: [] })),
    onFocusChanged: { addListener: vi.fn() },
  },
  alarms: {
    create: vi.fn(),
    onAlarm: { addListener: vi.fn() },
  },
  runtime: {
    onMessage: { addListener: vi.fn() },
    onInstalled: { addListener: vi.fn() },
    sendMessage: vi.fn(async () => {}),
    openOptionsPage: vi.fn(),
  },
};

// Reset before each test
beforeEach(() => {
  storageBacking = {};
  vi.clearAllMocks();
});
```

- [ ] **Step 6: `.eslintrc.json` schreiben**

Datei `.eslintrc.json`:

```json
{
  "env": {
    "browser": true,
    "es2022": true,
    "node": true,
    "webextensions": true
  },
  "parserOptions": {
    "ecmaVersion": 2022,
    "sourceType": "module"
  },
  "plugins": ["no-unsanitized"],
  "extends": ["eslint:recommended", "plugin:no-unsanitized/DOM"],
  "rules": {
    "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
    "no-console": "off"
  },
  "overrides": [
    {
      "files": ["tests/**/*.js"],
      "globals": {
        "describe": "readonly",
        "it": "readonly",
        "expect": "readonly",
        "beforeEach": "readonly",
        "afterEach": "readonly",
        "vi": "readonly"
      }
    }
  ]
}
```

- [ ] **Step 7: Verzeichnisse anlegen**

```bash
mkdir -p src/background src/content src/popup src/options src/onboarding src/lib src/assets tests/lib tests/background
```

- [ ] **Step 8: Dependencies installieren**

```bash
npm install
```

Expected: `node_modules/` wird angelegt, keine errors.

- [ ] **Step 9: Smoke-Test, dass Vitest läuft**

```bash
npx vitest run --reporter=verbose
```

Expected: "No test files found" — das ist OK. Kein crash.

- [ ] **Step 10: Commit**

```bash
git add .gitignore package.json package-lock.json vitest.config.js .eslintrc.json tests/setup.js
git commit -m "chore: bootstrap project with vitest and eslint"
```

---

## Task 2: `lib/time.js` — Datum-Helpers

**Files:**
- Create: `src/lib/time.js`
- Create: `tests/lib/time.test.js`

- [ ] **Step 1: Failing tests schreiben**

Datei `tests/lib/time.test.js`:

```js
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  localDateKey,
  localMidnightAfter,
  getWeekDateKeys,
} from '../../src/lib/time.js';

describe('localDateKey', () => {
  it('returns YYYY-MM-DD for a given timestamp in local time', () => {
    // 2026-05-20 14:30 local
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
    expect(d.getMonth()).toBe(5); // June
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
```

- [ ] **Step 2: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/lib/time.test.js
```

Expected: FAIL mit "Cannot find module '../../src/lib/time.js'" oder ähnlich.

- [ ] **Step 3: Implementation schreiben**

Datei `src/lib/time.js`:

```js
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
  d.setHours(24, 0, 0, 0); // sets to next day's 00:00:00.000 local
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
```

- [ ] **Step 4: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/lib/time.test.js
```

Expected: 3 describes, 6 tests, alle PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/time.js tests/lib/time.test.js
git commit -m "feat(lib): add time helpers for date keys, midnight, week range"
```

---

## Task 3: `lib/crypto.js` — Passwort-Hashing

**Files:**
- Create: `src/lib/crypto.js`
- Create: `tests/lib/crypto.test.js`

**Note:** Vitest läuft in Node, das hat `crypto.webcrypto.subtle` als `globalThis.crypto.subtle` ab Node 19+. Setup-File ergänzt das im nächsten Step.

- [ ] **Step 1: Setup um WebCrypto erweitern**

Datei `tests/setup.js` — diese Zeilen GANZ OBEN ergänzen (vor dem `chrome`-Mock):

```js
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}
```

- [ ] **Step 2: Failing tests schreiben**

Datei `tests/lib/crypto.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/crypto.js';

describe('hashPassword', () => {
  it('returns a base64 salt and hash', async () => {
    const { salt, hash } = await hashPassword('mypassword');
    expect(typeof salt).toBe('string');
    expect(typeof hash).toBe('string');
    expect(salt.length).toBeGreaterThan(0);
    expect(hash.length).toBeGreaterThan(0);
  });

  it('produces different salts on subsequent calls with the same password', async () => {
    const a = await hashPassword('same');
    const b = await hashPassword('same');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });
});

describe('verifyPassword', () => {
  it('returns true for the correct password', async () => {
    const { salt, hash } = await hashPassword('correct-horse-battery-staple');
    const ok = await verifyPassword('correct-horse-battery-staple', salt, hash);
    expect(ok).toBe(true);
  });

  it('returns false for an incorrect password', async () => {
    const { salt, hash } = await hashPassword('correct');
    const ok = await verifyPassword('wrong', salt, hash);
    expect(ok).toBe(false);
  });

  it('returns false if the salt does not match', async () => {
    const { hash } = await hashPassword('p');
    const { salt: otherSalt } = await hashPassword('p');
    const ok = await verifyPassword('p', otherSalt, hash);
    expect(ok).toBe(false);
  });
});
```

- [ ] **Step 3: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/lib/crypto.test.js
```

Expected: FAIL mit "Cannot find module".

- [ ] **Step 4: Implementation schreiben**

Datei `src/lib/crypto.js`:

```js
const PBKDF2_ITERATIONS = 250000;
const HASH_BYTES = 32;
const SALT_BYTES = 16;

function bufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function base64ToBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveHash(password, saltBytes) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BYTES * 8
  );
  return new Uint8Array(bits);
}

/**
 * Hash a password with a fresh random salt.
 * @param {string} password
 * @returns {Promise<{salt: string, hash: string}>} base64-encoded
 */
export async function hashPassword(password) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hashBytes = await deriveHash(password, saltBytes);
  return {
    salt: bufferToBase64(saltBytes),
    hash: bufferToBase64(hashBytes),
  };
}

/**
 * Verify a candidate password against a stored salt+hash using constant-time compare.
 * @param {string} candidate
 * @param {string} saltB64
 * @param {string} hashB64
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(candidate, saltB64, hashB64) {
  const saltBytes = base64ToBuffer(saltB64);
  const expectedBytes = base64ToBuffer(hashB64);
  const candidateBytes = await deriveHash(candidate, saltBytes);

  if (candidateBytes.length !== expectedBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedBytes.length; i++) {
    diff |= candidateBytes[i] ^ expectedBytes[i];
  }
  return diff === 0;
}
```

- [ ] **Step 5: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/lib/crypto.test.js
```

Expected: 5 Tests, alle PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/crypto.js tests/lib/crypto.test.js tests/setup.js
git commit -m "feat(lib): add PBKDF2 password hashing with constant-time verify"
```

---

## Task 4: `lib/storage.js` — Storage-Wrapper

**Files:**
- Create: `src/lib/storage.js`
- Create: `tests/lib/storage.test.js`

- [ ] **Step 1: Failing tests schreiben**

Datei `tests/lib/storage.test.js`:

```js
import { describe, it, expect, beforeEach } from 'vitest';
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
    // unspecified fields keep defaults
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
    // Today is 2026-05-20 in this test
    const now = new Date(2026, 4, 20, 12, 0, 0).getTime();
    await addSecondsToUsage('2026-05-20', 10); // 0 days old — keep
    await addSecondsToUsage('2026-05-06', 10); // 14 days — keep boundary
    await addSecondsToUsage('2026-05-05', 10); // 15 days — drop
    await addSecondsToUsage('2026-04-01', 10); // very old — drop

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
```

- [ ] **Step 2: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/lib/storage.test.js
```

Expected: FAIL.

- [ ] **Step 3: Implementation schreiben**

Datei `src/lib/storage.js`:

```js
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
```

- [ ] **Step 4: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/lib/storage.test.js
```

Expected: alle Tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/storage.js tests/lib/storage.test.js
git commit -m "feat(lib): add storage wrapper with usage retention and default fallbacks"
```

---

## Task 5: `manifest.json`

**Files:**
- Create: `src/manifest.json`

- [ ] **Step 1: Manifest schreiben**

Datei `src/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Instagram Limiter",
  "version": "0.1.0",
  "description": "Setzt ein Tageslimit für instagram.com mit Override (30s + Passwort, 10 Min Freischaltung).",
  "permissions": ["storage", "tabs", "alarms"],
  "host_permissions": ["*://*.instagram.com/*"],
  "background": {
    "service_worker": "background/service-worker.js",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": ["*://*.instagram.com/*"],
      "js": ["content/overlay.js"],
      "css": ["content/overlay.css"],
      "run_at": "document_idle"
    }
  ],
  "action": {
    "default_popup": "popup/popup.html",
    "default_title": "Instagram Limiter",
    "default_icon": {
      "16": "assets/icon-16.png",
      "48": "assets/icon-48.png",
      "128": "assets/icon-128.png"
    }
  },
  "icons": {
    "16": "assets/icon-16.png",
    "48": "assets/icon-48.png",
    "128": "assets/icon-128.png"
  },
  "options_page": "options/options.html",
  "incognito": "not_allowed"
}
```

- [ ] **Step 2: Commit**

```bash
git add src/manifest.json
git commit -m "feat: add MV3 manifest with minimal permissions"
```

---

## Task 6: Service Worker — `isInstagramUrl` + `accumulateElapsed`

**Files:**
- Create: `src/background/state-machine.js`
- Create: `tests/background/state-machine.test.js`

**Decision:** State-Machine-Logik wird aus dem Service Worker in `state-machine.js` ausgelagert, damit sie ohne Chrome-API-Aufrufe testbar ist. Der Service Worker selbst (`service-worker.js`, Task 10) ist nur noch Event-Wiring.

- [ ] **Step 1: Failing tests schreiben**

Datei `tests/background/state-machine.test.js`:

```js
import { describe, it, expect, beforeEach } from 'vitest';
import {
  isInstagramUrl,
  accumulateElapsed,
} from '../../src/background/state-machine.js';
import { getUsage, addSecondsToUsage } from '../../src/lib/storage.js';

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
    const end = new Date(2026, 4, 20, 12, 0, 0).getTime(); // 2 hours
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
```

- [ ] **Step 2: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/background/state-machine.test.js
```

Expected: FAIL.

- [ ] **Step 3: Implementation schreiben**

Datei `src/background/state-machine.js`:

```js
import { localDateKey, localMidnightAfter } from '../lib/time.js';
import { addSecondsToUsage } from '../lib/storage.js';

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

  // Cap to MAX_SINGLE_SPAN_SECONDS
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
```

- [ ] **Step 4: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/background/state-machine.test.js
```

Expected: alle 9 Tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/background/state-machine.js tests/background/state-machine.test.js
git commit -m "feat(background): add isInstagramUrl and accumulateElapsed with midnight split"
```

---

## Task 7: Service Worker — `recomputeActiveState`

**Files:**
- Modify: `src/background/state-machine.js`
- Modify: `tests/background/state-machine.test.js`

- [ ] **Step 1: Failing tests ergänzen**

In `tests/background/state-machine.test.js` AM ENDE der Datei anhängen:

```js
import {
  recomputeActiveState,
} from '../../src/background/state-machine.js';
import {
  getCurrentSession,
  setCurrentSession,
} from '../../src/lib/storage.js';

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

  it('inactive → active: starts session', async () => {
    mockFocusedIgTab(42);
    await recomputeActiveState(1000);
    const s = await getCurrentSession();
    expect(s).toEqual({ startedAt: 1000, tabId: 42 });
  });

  it('active → inactive: accumulates and clears session', async () => {
    await setCurrentSession({ startedAt: 0, tabId: 42 });
    mockUnfocused();
    await recomputeActiveState(5000);
    expect(await getCurrentSession()).toBe(null);
    const u = await getUsage(
      new Date(2500).toISOString().slice(0, 10)
    );
    // 5 seconds were accumulated; can't easily assert the exact key without
    // knowing local TZ here, so just check session was cleared.
  });

  it('active → active same tab: no change to startedAt', async () => {
    await setCurrentSession({ startedAt: 1000, tabId: 42 });
    mockFocusedIgTab(42);
    await recomputeActiveState(5000);
    const s = await getCurrentSession();
    expect(s.startedAt).toBe(1000);
    expect(s.tabId).toBe(42);
  });

  it('active → active different tab (still IG): updates tabId, keeps startedAt', async () => {
    await setCurrentSession({ startedAt: 1000, tabId: 42 });
    mockFocusedIgTab(99);
    await recomputeActiveState(5000);
    const s = await getCurrentSession();
    expect(s.startedAt).toBe(1000);
    expect(s.tabId).toBe(99);
  });

  it('inactive → inactive: no session created', async () => {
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
```

- [ ] **Step 2: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/background/state-machine.test.js
```

Expected: FAIL — `recomputeActiveState is not a function`.

- [ ] **Step 3: Implementation ergänzen**

In `src/background/state-machine.js` AM ENDE anhängen:

```js
import { getCurrentSession, setCurrentSession } from '../lib/storage.js';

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
  // !session && !isActive → nothing to do
  // session && isActive && same tab → nothing to do
}
```

**Wichtig:** Der `import`-Statement steht oben in der Datei mit den anderen Imports. ESLint würde sonst meckern. Korrekte Form:

Die Datei `src/background/state-machine.js` sollte jetzt so aussehen (komplette Datei zur Klarheit):

```js
import { localDateKey, localMidnightAfter } from '../lib/time.js';
import {
  addSecondsToUsage,
  getCurrentSession,
  setCurrentSession,
} from '../lib/storage.js';

const MAX_SINGLE_SPAN_SECONDS = 30 * 60;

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
```

Bonus: Die doppelten `import`-Statements aus dem Test-File AM ENDE können entfernt werden — die Imports sind oben schon vorhanden. Korrigiere `tests/background/state-machine.test.js` so, dass alle `import`-Statements oben stehen.

- [ ] **Step 4: Test-Imports konsolidieren**

Öffne `tests/background/state-machine.test.js` und stelle sicher, dass die `import`-Statements GANZ OBEN stehen — nicht am Ende:

```js
import { describe, it, expect, beforeEach } from 'vitest';
import {
  isInstagramUrl,
  accumulateElapsed,
  recomputeActiveState,
} from '../../src/background/state-machine.js';
import {
  getUsage,
  addSecondsToUsage,
  getCurrentSession,
  setCurrentSession,
} from '../../src/lib/storage.js';
```

Entferne dann die doppelten `import`-Zeilen, die du in Step 1 dieser Task am Ende anhängen wolltest.

- [ ] **Step 5: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/background/state-machine.test.js
```

Expected: alle Tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/background/state-machine.js tests/background/state-machine.test.js
git commit -m "feat(background): add recomputeActiveState state machine"
```

---

## Task 8: Service Worker — `checkLimitReached`

**Files:**
- Create: `src/background/limit-check.js`
- Create: `tests/background/limit-check.test.js`

- [ ] **Step 1: Failing tests schreiben**

Datei `tests/background/limit-check.test.js`:

```js
import { describe, it, expect, beforeEach, vi } from 'vitest';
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
    await setSettings({ dailyLimitMinutes: 1 }); // 60s
    const today = localDateKey(Date.now());
    await addSecondsToUsage(today, 120); // over limit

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
    await addSecondsToUsage(today, 60); // 1 minute, under 10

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
```

- [ ] **Step 2: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/background/limit-check.test.js
```

Expected: FAIL.

- [ ] **Step 3: Implementation schreiben**

Datei `src/background/limit-check.js`:

```js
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
```

- [ ] **Step 4: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/background/limit-check.test.js
```

Expected: alle 6 Tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/background/limit-check.js tests/background/limit-check.test.js
git commit -m "feat(background): add checkLimitReached with override-aware block broadcast"
```

---

## Task 9: Service Worker — `grantOverride` und `checkOverrideExpired`

**Files:**
- Create: `src/background/override.js`
- Create: `tests/background/override.test.js`

- [ ] **Step 1: Failing tests schreiben**

Datei `tests/background/override.test.js`:

```js
import { describe, it, expect, vi } from 'vitest';
import { grantOverride, checkOverrideExpired } from '../../src/background/override.js';
import {
  setSettings,
  getActiveOverride,
  setActiveOverride,
  getCurrentSession,
  getUsage,
} from '../../src/lib/storage.js';
import { localDateKey } from '../../src/lib/time.js';

describe('grantOverride', () => {
  it('sets activeOverride.expiresAt to now + overrideDurationMinutes*60*1000', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    const now = 1_000_000;
    await grantOverride(7, now);
    const o = await getActiveOverride();
    expect(o.expiresAt).toBe(now + 10 * 60 * 1000);
  });

  it('increments overrideCount for today', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    const now = Date.now();
    await grantOverride(7, now);
    await grantOverride(7, now);
    const today = localDateKey(now);
    expect((await getUsage(today)).overrideCount).toBe(2);
  });

  it('restarts the current session at the override time on the given tab', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    const now = 1_000_000;
    await grantOverride(99, now);
    const s = await getCurrentSession();
    expect(s).toEqual({ startedAt: now, tabId: 99 });
  });

  it('broadcasts override-granted to all IG tabs', async () => {
    await setSettings({ overrideDurationMinutes: 10 });
    chrome.tabs.query.mockResolvedValueOnce([
      { id: 1, url: 'https://instagram.com/' },
      { id: 2, url: 'https://www.instagram.com/' },
    ]);
    await grantOverride(1, Date.now());
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, { type: 'override-granted' });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(2, { type: 'override-granted' });
  });
});

describe('checkOverrideExpired', () => {
  it('clears activeOverride when expiresAt has passed', async () => {
    const now = 2_000_000;
    await setActiveOverride({ expiresAt: 1_000_000 });
    await checkOverrideExpired(now);
    expect(await getActiveOverride()).toBe(null);
  });

  it('keeps activeOverride when expiresAt is in the future', async () => {
    const now = 1_000_000;
    await setActiveOverride({ expiresAt: 2_000_000 });
    await checkOverrideExpired(now);
    expect((await getActiveOverride()).expiresAt).toBe(2_000_000);
  });

  it('is a no-op when no active override is set', async () => {
    await checkOverrideExpired(Date.now());
    expect(await getActiveOverride()).toBe(null);
  });
});
```

- [ ] **Step 2: Tests laufen lassen, sollten failen**

```bash
npx vitest run tests/background/override.test.js
```

Expected: FAIL.

- [ ] **Step 3: Implementation schreiben**

Datei `src/background/override.js`:

```js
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
```

- [ ] **Step 4: Tests laufen lassen, sollten grün sein**

```bash
npx vitest run tests/background/override.test.js
```

Expected: alle 7 Tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/background/override.js tests/background/override.test.js
git commit -m "feat(background): add grantOverride and checkOverrideExpired"
```

---

## Task 10: Service Worker — Event-Wiring

**Files:**
- Create: `src/background/service-worker.js`

**Note:** Diese Datei ist reines Glue-Code: registriert Listener, ruft die getesteten Module auf. Sie wird NICHT in Unit-Tests abgedeckt (Side-Effects beim Modul-Load), sondern im manuellen Smoke-Test.

- [ ] **Step 1: Service Worker schreiben**

Datei `src/background/service-worker.js`:

```js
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
chrome.tabs.onActivated.addListener(() => recomputeActiveState().then(checkLimitReached));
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

// Set up tick on install/startup
chrome.runtime.onInstalled.addListener(async () => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  if (!(await isOnboardingComplete())) {
    await chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/onboarding.html') });
  }
});

chrome.runtime.onStartup?.addListener?.(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
});

// Re-register alarm defensively on every worker start (MV3 SW can be killed)
chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });

// Message handler from content script / popup / options
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'verify-password') {
      const settings = await getSettings();
      if (!settings.passwordHash || !settings.passwordSalt) {
        sendResponse({ ok: false, reason: 'no-password-set' });
        return;
      }
      const ok = await verifyPassword(msg.password, settings.passwordSalt, settings.passwordHash);
      if (ok) {
        await grantOverride(sender.tab?.id ?? -1);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, reason: 'wrong-password' });
      }
      return;
    }

    if (msg.type === 'recompute') {
      await tick();
      sendResponse({ ok: true });
      return;
    }
  })();
  return true; // keep channel open for async sendResponse
});
```

- [ ] **Step 2: Lint check**

```bash
npx eslint src/background/service-worker.js
```

Expected: keine Errors. Warnings über `_` sind OK.

- [ ] **Step 3: Commit**

```bash
git add src/background/service-worker.js
git commit -m "feat(background): wire service worker events to state machine"
```

---

## Task 11: Content Script — Block-Overlay

**Files:**
- Create: `src/content/overlay.js`
- Create: `src/content/overlay.css`

**Note:** Content Script läuft im Page-Kontext, nicht im Test-Environment. Verifikation passiert im manuellen Smoke-Test (Task 17).

- [ ] **Step 1: Overlay-CSS schreiben**

Datei `src/content/overlay.css`:

```css
#ig-limiter-overlay-root {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 15, 20, 0.96);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: #fff;
}

#ig-limiter-overlay-root * {
  box-sizing: border-box;
}

#ig-limiter-card {
  max-width: 480px;
  width: 90%;
  padding: 32px;
  background: #1a1a22;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  text-align: center;
}

#ig-limiter-card h1 {
  font-size: 24px;
  margin: 0 0 8px 0;
  font-weight: 600;
}

#ig-limiter-card p {
  font-size: 15px;
  color: rgba(255, 255, 255, 0.75);
  margin: 0 0 24px 0;
  line-height: 1.5;
}

#ig-limiter-countdown {
  font-size: 56px;
  font-weight: 200;
  color: #E1306C;
  margin: 16px 0;
  font-variant-numeric: tabular-nums;
}

#ig-limiter-continue-btn,
#ig-limiter-submit-btn {
  background: #E1306C;
  color: #fff;
  border: none;
  border-radius: 8px;
  padding: 12px 24px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  width: 100%;
}

#ig-limiter-continue-btn:disabled {
  background: rgba(225, 48, 108, 0.3);
  cursor: not-allowed;
}

#ig-limiter-password {
  width: 100%;
  padding: 12px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(0, 0, 0, 0.3);
  color: #fff;
  font-size: 15px;
  margin: 8px 0 16px 0;
}

#ig-limiter-error {
  color: #ff5252;
  font-size: 14px;
  margin-top: 8px;
  min-height: 18px;
}

#ig-limiter-stats {
  margin-top: 16px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
}
```

- [ ] **Step 2: Overlay-JS schreiben**

Datei `src/content/overlay.js`:

```js
const OVERLAY_ID = 'ig-limiter-overlay-root';
const DELAY_SECONDS = 30;

let overlayShown = false;
let mutationObserver = null;

function buildOverlay() {
  const root = document.createElement('div');
  root.id = OVERLAY_ID;

  const card = document.createElement('div');
  card.id = 'ig-limiter-card';

  const h1 = document.createElement('h1');
  h1.textContent = 'Tageslimit erreicht';
  card.appendChild(h1);

  const intro = document.createElement('p');
  intro.textContent =
    'Du hast dein heutiges Instagram-Limit aufgebraucht. Warte den Countdown ab und gib dein Passwort ein, um 10 Minuten zusätzlich freizuschalten.';
  card.appendChild(intro);

  const countdown = document.createElement('div');
  countdown.id = 'ig-limiter-countdown';
  countdown.textContent = String(DELAY_SECONDS);
  card.appendChild(countdown);

  const continueBtn = document.createElement('button');
  continueBtn.id = 'ig-limiter-continue-btn';
  continueBtn.textContent = 'Bitte warten...';
  continueBtn.disabled = true;
  card.appendChild(continueBtn);

  const passwordContainer = document.createElement('div');
  passwordContainer.id = 'ig-limiter-password-container';
  passwordContainer.style.display = 'none';

  const passwordInput = document.createElement('input');
  passwordInput.type = 'password';
  passwordInput.id = 'ig-limiter-password';
  passwordInput.autocomplete = 'off';
  passwordInput.placeholder = 'Passwort eingeben';
  passwordContainer.appendChild(passwordInput);

  const submitBtn = document.createElement('button');
  submitBtn.id = 'ig-limiter-submit-btn';
  submitBtn.textContent = 'Freischalten';
  passwordContainer.appendChild(submitBtn);

  const errorDiv = document.createElement('div');
  errorDiv.id = 'ig-limiter-error';
  errorDiv.textContent = '';
  passwordContainer.appendChild(errorDiv);

  card.appendChild(passwordContainer);

  root.appendChild(card);

  // Countdown logic
  let remaining = DELAY_SECONDS;
  const interval = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(interval);
      countdown.textContent = '0';
      continueBtn.textContent = 'Weiter';
      continueBtn.disabled = false;
    } else {
      countdown.textContent = String(remaining);
    }
  }, 1000);

  continueBtn.addEventListener('click', () => {
    if (continueBtn.disabled) return;
    continueBtn.style.display = 'none';
    countdown.style.display = 'none';
    passwordContainer.style.display = 'block';
    passwordInput.focus();
  });

  async function submitPassword() {
    const password = passwordInput.value;
    if (!password) return;
    submitBtn.disabled = true;
    errorDiv.textContent = '';
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'verify-password',
        password,
      });
      if (response && response.ok) {
        // overlay will be removed by "override-granted" message
      } else {
        errorDiv.textContent =
          response?.reason === 'no-password-set'
            ? 'Kein Passwort gesetzt. Öffne die Optionen.'
            : 'Falsches Passwort.';
        passwordInput.value = '';
      }
    } finally {
      submitBtn.disabled = false;
    }
  }

  submitBtn.addEventListener('click', submitPassword);
  passwordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitPassword();
  });

  return root;
}

function showOverlay() {
  if (overlayShown) return;
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) existing.remove();
  const overlay = buildOverlay();
  document.documentElement.appendChild(overlay);
  overlayShown = true;
  // Block scrolling under the overlay
  document.documentElement.style.overflow = 'hidden';

  // Re-inject if SPA routing removes it
  if (!mutationObserver) {
    mutationObserver = new MutationObserver(() => {
      if (overlayShown && !document.getElementById(OVERLAY_ID)) {
        const replacement = buildOverlay();
        document.documentElement.appendChild(replacement);
      }
    });
    mutationObserver.observe(document.documentElement, { childList: true, subtree: true });
  }
}

function hideOverlay() {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) existing.remove();
  overlayShown = false;
  document.documentElement.style.overflow = '';
  if (mutationObserver) {
    mutationObserver.disconnect();
    mutationObserver = null;
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'show-block') {
    showOverlay();
  } else if (msg.type === 'override-granted') {
    hideOverlay();
  }
});

// On script load, ask service worker whether to show overlay (page reload case)
chrome.runtime.sendMessage({ type: 'recompute' }).catch(() => {
  // Service worker not ready yet — fine, it will message us via show-block
});
```

- [ ] **Step 3: Commit**

```bash
git add src/content/overlay.js src/content/overlay.css
git commit -m "feat(content): add block overlay with countdown and password prompt"
```

---

## Task 12: Onboarding-Page

**Files:**
- Create: `src/onboarding/onboarding.html`
- Create: `src/onboarding/onboarding.js`
- Create: `src/onboarding/onboarding.css`

- [ ] **Step 1: HTML schreiben**

Datei `src/onboarding/onboarding.html`:

```html
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Instagram Limiter — Setup</title>
  <link rel="stylesheet" href="onboarding.css">
</head>
<body>
  <main class="card">
    <h1>Willkommen</h1>
    <p>Lege dein tägliches Instagram-Limit und ein Passwort fest. Das Passwort brauchst du, um nach Ablauf des Limits 10 Minuten zusätzlich freizuschalten.</p>

    <form id="setup-form">
      <label>
        Tageslimit in Minuten (1–480)
        <input type="number" id="limit" min="1" max="480" required>
      </label>

      <label>
        Passwort (min. 4 Zeichen)
        <input type="password" id="password" minlength="4" required autocomplete="new-password">
      </label>

      <label>
        Passwort wiederholen
        <input type="password" id="password-confirm" minlength="4" required autocomplete="new-password">
      </label>

      <div id="error" class="error" aria-live="polite"></div>

      <button type="submit">Setup abschließen</button>
    </form>
  </main>
  <script type="module" src="onboarding.js"></script>
</body>
</html>
```

- [ ] **Step 2: CSS schreiben**

Datei `src/onboarding/onboarding.css`:

```css
* { box-sizing: border-box; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #0f0f14;
  color: #fff;
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.card {
  max-width: 480px;
  width: 100%;
  background: #1a1a22;
  border-radius: 16px;
  padding: 32px;
  border: 1px solid rgba(255,255,255,0.08);
}
h1 { margin: 0 0 12px; font-size: 24px; }
p { color: rgba(255,255,255,0.7); line-height: 1.5; margin: 0 0 24px; }
form { display: flex; flex-direction: column; gap: 16px; }
label { display: flex; flex-direction: column; gap: 6px; font-size: 14px; color: rgba(255,255,255,0.8); }
input {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.15);
  background: rgba(0,0,0,0.3);
  color: #fff;
  font-size: 15px;
}
button {
  background: #E1306C;
  color: #fff;
  border: none;
  border-radius: 8px;
  padding: 12px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  margin-top: 8px;
}
.error { color: #ff5252; font-size: 14px; min-height: 18px; }
```

- [ ] **Step 3: JS schreiben**

Datei `src/onboarding/onboarding.js`:

```js
import { setSettings, markOnboardingComplete } from '../lib/storage.js';
import { hashPassword } from '../lib/crypto.js';

const form = document.getElementById('setup-form');
const limitInput = document.getElementById('limit');
const passwordInput = document.getElementById('password');
const confirmInput = document.getElementById('password-confirm');
const errorDiv = document.getElementById('error');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorDiv.textContent = '';

  const limit = parseInt(limitInput.value, 10);
  if (isNaN(limit) || limit < 1 || limit > 480) {
    errorDiv.textContent = 'Limit muss zwischen 1 und 480 Minuten liegen.';
    return;
  }
  const password = passwordInput.value;
  if (password.length < 4) {
    errorDiv.textContent = 'Passwort muss mindestens 4 Zeichen lang sein.';
    return;
  }
  if (password !== confirmInput.value) {
    errorDiv.textContent = 'Passwörter stimmen nicht überein.';
    return;
  }

  const { salt, hash } = await hashPassword(password);
  await setSettings({
    dailyLimitMinutes: limit,
    passwordSalt: salt,
    passwordHash: hash,
  });
  await markOnboardingComplete();

  document.querySelector('.card').textContent = '';
  const h1 = document.createElement('h1');
  h1.textContent = 'Fertig.';
  const p = document.createElement('p');
  p.textContent = `Dein Tageslimit ist auf ${limit} Minuten gesetzt. Du kannst dieses Fenster jetzt schließen.`;
  document.querySelector('.card').append(h1, p);
});
```

- [ ] **Step 4: Commit**

```bash
git add src/onboarding/onboarding.html src/onboarding/onboarding.js src/onboarding/onboarding.css
git commit -m "feat(onboarding): add first-run setup for limit and password"
```

---

## Task 13: Popup — Stats-Anzeige

**Files:**
- Create: `src/popup/popup.html`
- Create: `src/popup/popup.js`
- Create: `src/popup/popup.css`

- [ ] **Step 1: HTML schreiben**

Datei `src/popup/popup.html`:

```html
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <main>
    <div class="header">
      <h1 id="status">Instagram Limiter</h1>
      <button id="options-btn" title="Einstellungen">⚙</button>
    </div>

    <section class="big-stat">
      <div class="label">Restzeit heute</div>
      <div class="value" id="remaining">—</div>
    </section>

    <section class="small-stat">
      <div>Genutzt: <span id="used">—</span></div>
      <div>Override: <span id="overrides">—</span>×</div>
    </section>

    <section class="week">
      <div class="label">Diese Woche</div>
      <div class="bars" id="week-bars"></div>
      <div class="bar-axis">
        <span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>
      </div>
    </section>
  </main>
  <script type="module" src="popup.js"></script>
</body>
</html>
```

- [ ] **Step 2: CSS schreiben**

Datei `src/popup/popup.css`:

```css
* { box-sizing: border-box; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #0f0f14;
  color: #fff;
  margin: 0;
  width: 280px;
}
main { padding: 16px; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
h1 { font-size: 14px; margin: 0; color: rgba(255,255,255,0.6); font-weight: 500; }
#options-btn {
  background: transparent;
  border: none;
  color: rgba(255,255,255,0.6);
  font-size: 18px;
  cursor: pointer;
  padding: 4px;
}
#options-btn:hover { color: #fff; }
.big-stat .label { font-size: 12px; color: rgba(255,255,255,0.5); }
.big-stat .value { font-size: 36px; font-weight: 300; color: #E1306C; margin-top: 4px; }
.small-stat { display: flex; gap: 12px; margin-top: 12px; font-size: 13px; color: rgba(255,255,255,0.7); }
.week { margin-top: 20px; }
.week .label { font-size: 12px; color: rgba(255,255,255,0.5); margin-bottom: 8px; }
.bars {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
  height: 60px;
  align-items: end;
}
.bars .bar {
  background: rgba(225, 48, 108, 0.4);
  border-radius: 3px;
  min-height: 2px;
}
.bars .bar.today { background: #E1306C; }
.bar-axis {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
  font-size: 10px;
  color: rgba(255,255,255,0.4);
  margin-top: 4px;
  text-align: center;
}
```

- [ ] **Step 3: JS schreiben**

Datei `src/popup/popup.js`:

```js
import { getSettings, getUsage } from '../lib/storage.js';
import { localDateKey, getWeekDateKeys } from '../lib/time.js';

function formatDuration(seconds) {
  if (seconds < 60) return `${Math.floor(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} Min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

async function render() {
  const settings = await getSettings();
  const limitSec = settings.dailyLimitMinutes * 60;
  const today = localDateKey(Date.now());
  const todayUsage = await getUsage(today);
  const remaining = Math.max(0, limitSec - todayUsage.secondsUsed);

  document.getElementById('remaining').textContent = formatDuration(remaining);
  document.getElementById('used').textContent = formatDuration(todayUsage.secondsUsed);
  document.getElementById('overrides').textContent = String(todayUsage.overrideCount);

  if (settings.dailyLimitMinutes === 0) {
    document.getElementById('status').textContent = 'Setup unvollständig';
  }

  // Week bars
  const weekKeys = getWeekDateKeys(Date.now());
  const usages = await Promise.all(weekKeys.map((k) => getUsage(k)));
  const max = Math.max(limitSec, ...usages.map((u) => u.secondsUsed), 1);
  const bars = document.getElementById('week-bars');
  bars.textContent = '';
  for (let i = 0; i < 7; i++) {
    const bar = document.createElement('div');
    bar.className = 'bar' + (i === 6 ? ' today' : '');
    const ratio = usages[i].secondsUsed / max;
    bar.style.height = `${Math.max(2, ratio * 60)}px`;
    bar.title = `${weekKeys[i]}: ${formatDuration(usages[i].secondsUsed)}`;
    bars.appendChild(bar);
  }
}

document.getElementById('options-btn').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

render();
```

- [ ] **Step 4: Commit**

```bash
git add src/popup/popup.html src/popup/popup.js src/popup/popup.css
git commit -m "feat(popup): add stats popup with remaining time and weekly bars"
```

---

## Task 14: Options-Page

**Files:**
- Create: `src/options/options.html`
- Create: `src/options/options.js`
- Create: `src/options/options.css`

- [ ] **Step 1: HTML schreiben**

Datei `src/options/options.html`:

```html
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Instagram Limiter — Einstellungen</title>
  <link rel="stylesheet" href="options.css">
</head>
<body>
  <main class="card">
    <h1>Einstellungen</h1>

    <section>
      <h2>Tageslimit</h2>
      <form id="limit-form">
        <label>
          Minuten pro Tag (1–480)
          <input type="number" id="limit" min="1" max="480" required>
        </label>
        <button type="submit">Speichern</button>
        <div id="limit-status" class="status"></div>
      </form>
    </section>

    <section>
      <h2>Passwort ändern</h2>
      <form id="password-form">
        <label>
          Aktuelles Passwort
          <input type="password" id="current-password" required autocomplete="current-password">
        </label>
        <label>
          Neues Passwort (min. 4 Zeichen)
          <input type="password" id="new-password" minlength="4" required autocomplete="new-password">
        </label>
        <label>
          Neues Passwort wiederholen
          <input type="password" id="new-password-confirm" minlength="4" required autocomplete="new-password">
        </label>
        <button type="submit">Passwort ändern</button>
        <div id="password-status" class="status"></div>
      </form>
    </section>

    <section>
      <h2>Passwort vergessen</h2>
      <p>Setze das Passwort zurück. Du musst 5 Minuten warten, bevor du ein neues setzen kannst.</p>
      <button id="reset-start-btn" type="button">Passwort-Reset starten</button>
      <div id="reset-status" class="status"></div>
    </section>

    <section>
      <h2>Alle Daten zurücksetzen</h2>
      <p>Löscht Einstellungen, Passwort und gesamte Nutzungs-Historie. Onboarding wird erneut gestartet.</p>
      <button id="wipe-btn" type="button" class="danger">Alles löschen</button>
    </section>
  </main>
  <script type="module" src="options.js"></script>
</body>
</html>
```

- [ ] **Step 2: CSS schreiben**

Datei `src/options/options.css`:

```css
* { box-sizing: border-box; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #0f0f14;
  color: #fff;
  margin: 0;
  padding: 32px 16px;
}
.card {
  max-width: 560px;
  margin: 0 auto;
  background: #1a1a22;
  border-radius: 16px;
  padding: 32px;
  border: 1px solid rgba(255,255,255,0.08);
}
h1 { margin: 0 0 24px; font-size: 24px; }
h2 { margin: 32px 0 12px; font-size: 16px; color: rgba(255,255,255,0.85); }
section:first-of-type h2 { margin-top: 0; }
p { color: rgba(255,255,255,0.65); line-height: 1.5; margin: 0 0 12px; font-size: 14px; }
form { display: flex; flex-direction: column; gap: 12px; }
label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: rgba(255,255,255,0.7); }
input {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.15);
  background: rgba(0,0,0,0.3);
  color: #fff;
  font-size: 15px;
}
button {
  background: #E1306C;
  color: #fff;
  border: none;
  border-radius: 8px;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  margin-top: 4px;
  align-self: flex-start;
}
button:disabled { opacity: 0.5; cursor: not-allowed; }
button.danger { background: #b03030; }
.status { font-size: 13px; min-height: 18px; margin-top: 4px; }
.status.ok { color: #4caf50; }
.status.err { color: #ff5252; }
section { border-top: 1px solid rgba(255,255,255,0.05); padding-top: 16px; }
section:first-of-type { border-top: none; padding-top: 0; }
```

- [ ] **Step 3: JS schreiben**

Datei `src/options/options.js`:

```js
import {
  getSettings,
  setSettings,
  resetAllData,
} from '../lib/storage.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';

const RESET_DELAY_MS = 5 * 60 * 1000;

function setStatus(el, msg, kind) {
  el.textContent = msg;
  el.className = `status ${kind}`;
}

async function init() {
  const settings = await getSettings();
  document.getElementById('limit').value = String(settings.dailyLimitMinutes || '');
}

document.getElementById('limit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = document.getElementById('limit-status');
  const val = parseInt(document.getElementById('limit').value, 10);
  if (isNaN(val) || val < 1 || val > 480) {
    setStatus(status, 'Limit muss zwischen 1 und 480 liegen.', 'err');
    return;
  }
  await setSettings({ dailyLimitMinutes: val });
  setStatus(status, 'Gespeichert.', 'ok');
});

document.getElementById('password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = document.getElementById('password-status');
  const current = document.getElementById('current-password').value;
  const next = document.getElementById('new-password').value;
  const confirm = document.getElementById('new-password-confirm').value;

  if (next !== confirm) {
    setStatus(status, 'Neue Passwörter stimmen nicht überein.', 'err');
    return;
  }
  if (next.length < 4) {
    setStatus(status, 'Passwort zu kurz.', 'err');
    return;
  }

  const settings = await getSettings();
  if (!settings.passwordHash || !settings.passwordSalt) {
    setStatus(status, 'Kein Passwort gesetzt — nutze Onboarding.', 'err');
    return;
  }
  const ok = await verifyPassword(current, settings.passwordSalt, settings.passwordHash);
  if (!ok) {
    setStatus(status, 'Aktuelles Passwort falsch.', 'err');
    return;
  }
  const { salt, hash } = await hashPassword(next);
  await setSettings({ passwordSalt: salt, passwordHash: hash });
  setStatus(status, 'Passwort geändert.', 'ok');
  e.target.reset();
});

document.getElementById('reset-start-btn').addEventListener('click', async () => {
  const btn = document.getElementById('reset-start-btn');
  const status = document.getElementById('reset-status');
  btn.disabled = true;

  const endsAt = Date.now() + RESET_DELAY_MS;
  function tick() {
    const remainingMs = endsAt - Date.now();
    if (remainingMs <= 0) {
      const newPw = prompt('Neues Passwort (min. 4 Zeichen):');
      if (newPw && newPw.length >= 4) {
        hashPassword(newPw).then(async ({ salt, hash }) => {
          await setSettings({ passwordSalt: salt, passwordHash: hash });
          setStatus(status, 'Passwort zurückgesetzt.', 'ok');
          btn.disabled = false;
        });
      } else {
        setStatus(status, 'Abgebrochen oder Passwort zu kurz.', 'err');
        btn.disabled = false;
      }
      return;
    }
    const minutes = Math.floor(remainingMs / 60000);
    const seconds = Math.floor((remainingMs % 60000) / 1000);
    setStatus(status, `Warte noch ${minutes}:${String(seconds).padStart(2, '0')} ...`, 'ok');
    setTimeout(tick, 1000);
  }
  tick();
});

document.getElementById('wipe-btn').addEventListener('click', async () => {
  if (!confirm('Wirklich alle Daten löschen?')) return;
  await resetAllData();
  alert('Alles gelöscht. Lade die Extension neu, um das Onboarding zu starten.');
});

init();
```

- [ ] **Step 4: Commit**

```bash
git add src/options/options.html src/options/options.js src/options/options.css
git commit -m "feat(options): add settings page with limit, password change, reset"
```

---

## Task 15: Platzhalter-Icons

**Files:**
- Create: `src/assets/icon-16.png`
- Create: `src/assets/icon-48.png`
- Create: `src/assets/icon-128.png`

- [ ] **Step 1: Icons generieren via Node-Script**

Erstelle ein temporäres Script `tmp-make-icons.mjs`:

```js
import { writeFileSync } from 'node:fs';

function makePng(size) {
  // Minimal pink-square PNG: this is the absolute simplest path — fill via
  // a 1x1 base64 PNG scaled by Chrome. Browsers handle 1x1 PNGs in manifests.
  // For a fancier icon, replace later with proper bitmaps.
  // Source: minimal 1x1 pink PNG.
  const pinkPixel = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6354e1306c0000000457494546000200ce0c0e7d0000000049454e44ae426082',
    'hex'
  );
  return pinkPixel;
}

writeFileSync('src/assets/icon-16.png', makePng(16));
writeFileSync('src/assets/icon-48.png', makePng(48));
writeFileSync('src/assets/icon-128.png', makePng(128));
console.log('Icons written.');
```

Run:
```bash
node tmp-make-icons.mjs
rm tmp-make-icons.mjs
```

**Alternative (manuell):** Falls das Script nicht klappt, lade drei beliebige PNG-Bilder in den passenden Größen (16x16, 48x48, 128x128) als Platzhalter herunter und lege sie in `src/assets/` ab.

- [ ] **Step 2: Verifizieren**

```bash
ls src/assets/
```

Expected: drei PNG-Dateien.

- [ ] **Step 3: Commit**

```bash
git add src/assets/
git commit -m "feat: add placeholder icons (16/48/128)"
```

---

## Task 16: README und Manual-Test-Doc

**Files:**
- Create: `README.md`
- Create: `docs/MANUAL-TEST.md`

- [ ] **Step 1: README schreiben**

Datei `README.md`:

````markdown
# Instagram Limiter

Chrome MV3 Extension, die instagram.com auf eine tägliche Minutenzahl limitiert. Bei Erreichen des Limits erscheint ein Block-Overlay mit zweistufigem Override (30 Sekunden Wartezeit + Passwort, 10 Minuten Freischaltung).

## Installation (lokal, als unpacked extension)

1. Repo clonen oder herunterladen.
2. Dependencies installieren und Tests laufen lassen:

   ```bash
   npm install
   npm test
   ```

3. Chrome öffnen → `chrome://extensions/` → "Entwicklermodus" rechts oben aktivieren.
4. "Entpackte Erweiterung laden" → den `src/`-Ordner dieses Projekts auswählen.
5. Beim ersten Start öffnet sich automatisch das Onboarding. Lege dein Limit und Passwort fest.

## Bedienung

- Klick auf das Extension-Icon → Popup zeigt Restzeit, heutige Nutzung, Wochen-Übersicht.
- Klick auf das Zahnrad im Popup → Optionen (Limit ändern, Passwort ändern, Reset).
- Bei Limit-Erreichen erscheint auf instagram.com ein Overlay. Warte 30 Sek, gib das Passwort ein → 10 Minuten Freischaltung.

## Entwicklung

- `npm test` — Vitest Unit-Tests
- `npm run test:watch` — Watch-Modus
- `npm run lint` — ESLint

Spec: [`docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md`](docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md)
Manual-Test-Checkliste: [`docs/MANUAL-TEST.md`](docs/MANUAL-TEST.md)

## Lizenz

Private/Personal use.
````

- [ ] **Step 2: Manual-Test-Doc schreiben**

Datei `docs/MANUAL-TEST.md`:

````markdown
# Manual Smoke Test

Diese Checkliste manuell durchlaufen nach jedem Refactor des Service Workers oder Content Scripts.

## Setup

1. `npm test` — alle Unit-Tests grün.
2. Extension in Chrome als unpacked extension laden (`src/`-Ordner).
3. Falls Onboarding-Tab nicht automatisch öffnet: in `chrome://extensions/` → "Details" → "Optionen" oder Extension neu laden.

## Tests

### A. Onboarding
- [ ] Onboarding-Form erscheint nach Erstinstallation
- [ ] Limit < 1 oder > 480 wird abgelehnt
- [ ] Passwort < 4 Zeichen wird abgelehnt
- [ ] Nicht-übereinstimmende Passwörter werden abgelehnt
- [ ] Erfolgreich gesetzt → Bestätigungs-Screen

### B. Tracking (Limit = 2 Min für diesen Test setzen)
- [ ] instagram.com öffnen, Tab im Vordergrund → Popup zeigt "Genutzt" steigend (30s Granularität)
- [ ] Tab in Hintergrund → "Genutzt" bleibt stehen
- [ ] Anderen IG-Tab fokussieren → Zähler läuft weiter
- [ ] Chrome-Fenster minimieren → Zähler stoppt

### C. Block-Overlay
- [ ] Limit erreichen → Overlay erscheint sofort (oder spätestens nach 30s-Tick)
- [ ] 30s-Countdown läuft korrekt herunter
- [ ] "Weiter"-Button erst nach Ablauf klickbar
- [ ] Passwort-Feld erscheint nach Klick
- [ ] Falsches Passwort → Fehlertext, Feld zurücksetzbar
- [ ] Korrektes Passwort → Overlay verschwindet
- [ ] Popup zeigt Override-Counter +1
- [ ] Nach 10 Min (oder Override-Duration verkürzt für Test): Overlay erscheint wieder

### D. Multi-Tab
- [ ] Zwei IG-Tabs gleichzeitig → Overlay in beiden
- [ ] Override in Tab A → Overlay verschwindet in Tab A und Tab B

### E. Options
- [ ] Limit-Form: neuer Wert wird gespeichert
- [ ] Passwort-Change: korrektes altes Passwort + neues → Erfolg
- [ ] Passwort-Change: falsches altes Passwort → Fehler
- [ ] Passwort-Reset: 5-Min-Countdown läuft, dann Prompt für neues Passwort
- [ ] "Alles löschen" → Onboarding startet beim nächsten Laden neu

### F. Edge Cases
- [ ] Browser-Restart mit aktiver Session → kein Datenverlust, Tracking läuft weiter
- [ ] Mitternacht überschreiten (Systemzeit umstellen für Test) → Limit ist resettet
- [ ] Extension via chrome://extensions/ deaktivieren und wieder aktivieren → State bleibt

## Bekannte Nicht-Features

- Inkognito wird nicht supportet (Extension dort deaktiviert).
- Deinstallation umgeht alle Limits — das ist by design.
````

- [ ] **Step 3: Commit**

```bash
git add README.md docs/MANUAL-TEST.md
git commit -m "docs: add README and manual smoke test checklist"
```

---

## Task 17: Final Test-Run + erster Manual Smoke Test

**Files:** keine Code-Änderungen, nur Verifikation.

- [ ] **Step 1: Alle Tests laufen lassen**

```bash
npm test
```

Expected: alle Tests in `tests/lib/*` und `tests/background/*` PASS.

- [ ] **Step 2: Lint laufen lassen**

```bash
npm run lint
```

Expected: keine Errors.

- [ ] **Step 3: Extension manuell laden und Smoke-Test ausführen**

1. Chrome → `chrome://extensions/`
2. Entwicklermodus aktivieren
3. "Entpackte Erweiterung laden" → `src/`-Ordner wählen
4. Manual-Test-Checkliste aus `docs/MANUAL-TEST.md` durchlaufen.

Falls Schritte fehlschlagen: Bug in `service-worker.js`, `overlay.js`, oder den UI-Pages — diagnostizieren über `chrome://extensions/` → "Service Worker inspect" + DevTools auf der IG-Seite für Content Script.

- [ ] **Step 4: Tag setzen für die initiale Version**

```bash
git tag -a v0.1.0 -m "v0.1.0 — initial working extension"
```

---

## Spec Coverage Check

Cross-referenced gegen Spec-Sektionen:

| Spec-Sektion | Wo umgesetzt |
|---|---|
| 2 Anforderungen: Zeitlimit | Task 4 (storage settings), Task 8 (checkLimitReached), Task 12 (onboarding) |
| 2 Tracking-Scope (Hostname endet auf instagram.com) | Task 6 (`isInstagramUrl`) |
| 2 Timer-Bedingung (nur aktiver Tab im fokussierten Fenster) | Task 7 (`recomputeActiveState`) |
| 2 Sperr-Verhalten (Block-Overlay) | Task 11 (`overlay.js`) |
| 2 Override-Flow (30s + Passwort, 10 Min) | Task 11 (Countdown/UI), Task 9 (grantOverride) |
| 2 Reset um Mitternacht | Task 2 (`localDateKey`), Task 4 (Datum-Keyed Storage) |
| 2 Popup-Inhalt (Restzeit, heute, Woche) | Task 13 |
| 2 Nicht-funktional: kein Build-Step | Task 5 (manifest mit Plain ES Modules) |
| 2 Passwort niemals Klartext | Task 3 (`crypto.js`), Task 12, Task 14 |
| 3 Komponenten-Aufteilung | Tasks 2-14 entsprechen Dateistruktur 1:1 |
| 4 Daten-Modell | Task 4 (storage.js definiert alle Keys mit Defaults) |
| 5 `recomputeActiveState` | Task 7 |
| 5 `accumulateElapsed` mit Mitternacht-Split | Task 6 |
| 5 `checkLimitReached` | Task 8 |
| 5 `grantOverride` mit Session-Neustart | Task 9 |
| 5 `checkOverrideExpired` | Task 9 |
| 5 30s-Tick | Task 10 (`chrome.alarms` in service-worker.js) |
| 6 PBKDF2 + Salt + Const-Time | Task 3 |
| 6 Permissions minimal | Task 5 (manifest) |
| 7 Edge Cases: Crash-Recovery (Cap auf 30 Min) | Task 6 (Cap in accumulateElapsed) |
| 7 Tab-zu-Tab innerhalb IG | Task 7 (Test deckt das ab) |
| 7 Mitternacht-Split | Task 6 (Test deckt das ab) |
| 7 Passwort-Reset mit 5 Min Reibung | Task 14 |
| 7 Multi-Tab Overlay-Broadcast | Task 8 + Task 9 |
| 7 SPA-Re-Render | Task 11 (MutationObserver) |
| 7 Override abgelaufen → Block wieder | Task 10 (`tick()` ruft expired vor checkLimit) |
| 7 Inkognito disabled | Task 5 (`"incognito": "not_allowed"`) |
| 8 Unit Tests `lib/` | Tasks 2, 3, 4 |
| 8 Background-Logic-Tests | Tasks 6, 7, 8, 9 |
| 8 Manual Smoke-Test | Task 16 (`docs/MANUAL-TEST.md`) + Task 17 |
| 10 Icons / Styling / Coverage | Task 15 / Tasks 11, 12, 13, 14 / Task 17 |

Keine Lücken gefunden.

---

## Done.

Wenn alle 17 Tasks abgeschlossen sind, ist v0.1.0 funktionsfähig. Mögliche Erweiterungen (bewusst out-of-scope, siehe Spec Sektion 9): Sync, Statistik-Export, Übersetzung, andere Browser.
