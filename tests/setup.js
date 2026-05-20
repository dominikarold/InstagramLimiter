import { webcrypto } from 'node:crypto';
import { vi, beforeEach } from 'vitest';

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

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
