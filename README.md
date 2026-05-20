# Instagram Limiter

> A Chrome extension that doesn't *block* Instagram — it puts a hurdle between you and infinite scrolling.

Instagram is useful. For some, it's part of the job. But it's designed to keep you longer than you wanted to stay. This extension sets a daily time limit on `instagram.com`, and when you hit it, it doesn't slam the door — it makes the next minute cost something:

1. **30 seconds of waiting.** A countdown you can't skip.
2. **A password.** You set it once. If you can't remember it, that says something.
3. **10 minutes of access.** Then the wait + password again.

The point isn't to make Instagram impossible. The point is to make *unconscious* Instagram impossible — to put just enough friction in the loop that you have to consciously choose to keep scrolling. If you genuinely need to check a DM or post a story, fine. If you're about to lose 20 minutes to reels, the hurdle gives you a moment to notice.

---

## Features

- **Daily time limit**, set during onboarding (1–480 min).
- **Foreground-only tracking** — time only counts while an Instagram tab is the active foreground tab of the focused window. Background tabs don't count.
- **Two-stage override** — 30-second countdown plus a password you set yourself.
- **10-minute access window** per successful override.
- **Per-day override counter** in the popup, so you can see how often you've talked yourself into "just five more minutes".
- **Weekly usage bars** so you can spot patterns.
- **Reset at local midnight.** No timezone games.
- **Local-only** — no telemetry, no sync backend, no external network calls. Everything lives in `chrome.storage.local`.
- **Manifest V3**, minimal permissions (`storage`, `tabs`, `alarms`, host: `*.instagram.com`).
- **Password hashing** with PBKDF2 (250k iterations, SHA-256, random salt, constant-time compare). Cleartext never persists.

## Anti-Features (intentionally not included)

- **No "block forever" mode.** This isn't a parental filter.
- **No anti-removal tricks.** You can uninstall the extension in two clicks. That's by design — the goal is mindful use, not a cage.
- **No incognito support.** The extension is disabled in incognito (`"incognito": "not_allowed"`).
- **No cloud sync.** Your usage data stays on your machine.

## Installation (unpacked extension)

1. Clone or download this repo.
2. Install dev dependencies and run the test suite:

   ```bash
   npm install
   npm test
   ```

3. Open Chrome → `chrome://extensions/` → toggle **Developer mode** (top right).
4. Click **Load unpacked** and select the `src/` directory.
5. The onboarding tab opens automatically. Set your daily limit and a password.

## Usage

- Click the extension icon to see remaining time, today's usage, and the weekly bars.
- Click the gear icon in the popup to open settings (change limit, change password, password reset, full data wipe).
- When you hit the limit, an overlay appears on instagram.com with the 30-second countdown and password prompt.

## Development

- `npm test` — Vitest unit tests (52 tests across 6 files)
- `npm run test:watch` — watch mode
- `npm run lint` — ESLint

**Architecture:** A background service worker subscribes to `chrome.tabs` and `chrome.windows` events and a 30-second `chrome.alarms` tick. State persists to `chrome.storage.local` (date-keyed usage, settings, current session, active override). On limit hit, the worker broadcasts a message to all Instagram tabs; a content script renders a full-screen overlay with the countdown and password prompt.

**Design docs:**
- [`docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md`](docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md) — full spec
- [`docs/superpowers/plans/2026-05-20-instagram-limiter.md`](docs/superpowers/plans/2026-05-20-instagram-limiter.md) — 17-task implementation plan with TDD steps
- [`docs/MANUAL-TEST.md`](docs/MANUAL-TEST.md) — smoke test checklist

## License

MIT.
