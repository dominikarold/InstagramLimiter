# Instagram Limiter — Chrome Extension (Design)

**Datum:** 2026-05-20
**Owner:** Dominik Arold
**Status:** Approved (Brainstorming-Phase abgeschlossen)

---

## 1. Ziel

Eine Chrome Extension (Manifest V3), die instagram.com pro Tag auf eine vom User festgelegte Minutenzahl limitiert. Bei Erreichen des Limits erscheint ein Block-Overlay mit zweistufigem Override (30 Sekunden Wartezeit + Passwort), das nach erfolgreicher Authentifizierung Instagram für 10 Minuten wieder freischaltet. Reset des Tageskontingents um Mitternacht (lokale Zeit).

Die Extension ist zur lokalen Nutzung gedacht (Installation als "unpacked extension"), keine Chrome-Web-Store-Distribution.

## 2. Anforderungen

### Funktional

- **Limit-Typ:** Zeitlimit pro Tag, vom User beim ersten Start festgelegt (1–480 Min, kein Default).
- **Tracking-Scope:** Komplettes instagram.com (alle Pfade — Feed, Reels, Stories, DMs, Profil). Konkret: jede URL, deren Hostname auf `instagram.com` endet (matched also auch `www.instagram.com` und potenzielle Subdomains wie `help.instagram.com`). Andere Meta-Properties (Threads, Facebook) sind nicht im Scope.
- **Timer-Bedingung:** Zeit zählt nur, wenn ein instagram.com-Tab im aktiven Tab des fokussierten Browserfensters liegt. Hintergrund-Tabs und unfokussierte Fenster pausieren den Timer.
- **Sperr-Verhalten:** Block-Overlay (kein Redirect), eingeblendet vom Content Script.
- **Override-Flow:** 30 Sekunden Countdown + Passwort-Eingabe. Erfolg = 10 Minuten Freischaltung, Override-Counter +1.
- **Reset-Zeitpunkt:** 00:00 lokale Zeit des Geräts (Datum-Keyed Storage = automatischer Reset). Bei Zeitzonenwechsel (Reise) verschiebt sich der Reset entsprechend mit; das ist akzeptiertes Verhalten.
- **Popup-Inhalt:** Restzeit heute, heute genutzte Zeit, Wochen-Übersicht als Balken.

### Nicht-funktional

- **Manifest V3** (aktueller Chrome-Standard).
- **Keine externen Netzwerk-Calls** (keine Telemetrie, keine Sync-Backends).
- **Kein Build-Step** — Plain ES Modules, direkt ladbar als unpacked extension.
- **Passwort niemals im Klartext gespeichert** — PBKDF2-Hash mit Salt.

### Bewusst nicht im Scope

- Sync zwischen Geräten / `chrome.storage.sync`.
- Inkognito-Modus (Standard-Verhalten: Extension dort deaktiviert).
- Anti-Removal-Tricks (Deinstallation via `chrome://extensions` bleibt möglich; akzeptiert).
- Andere Plattformen (Firefox, Edge, Mobile).

## 3. Architektur

**Ansatz: Service Worker mit Tab-Fokus-Tracking** (vor B `declarativeNetRequest` und C Content-Script-Heartbeats gewählt).

### Komponenten-Übersicht

```
┌────────────────────────────────────────────────────────────────┐
│  Chrome Browser                                                │
│                                                                │
│  ┌──────────────┐  Messages   ┌──────────────────────────┐    │
│  │ Content      │◀───────────▶│ Background Service Worker │    │
│  │ Script       │             │ (state machine + timers)  │    │
│  │ (Overlay)    │             └────────────┬─────────────┘    │
│  └──────────────┘                          │                   │
│       ▲                                    ▼                   │
│       │ injected on              ┌──────────────────┐         │
│       │ instagram.com            │ chrome.storage   │         │
│       │                          │ .local (JSON)    │         │
│  ┌──────────────┐                └──────────────────┘         │
│  │ Popup        │◀─────reads─────────┘   ▲                    │
│  │ (Stats)      │                        │                    │
│  └──────────────┘                  reads/writes               │
│                                          │                    │
│  ┌──────────────┐    ┌──────────────┐  ──┘                    │
│  │ Onboarding   │    │ Options      │                          │
│  │ (1st run)    │    │ (settings)   │                          │
│  └──────────────┘    └──────────────┘                          │
└────────────────────────────────────────────────────────────────┘
```

### Dateistruktur

```
instagram-limiter/
├── manifest.json
├── background/
│   └── service-worker.js
├── content/
│   ├── overlay.js
│   └── overlay.css
├── popup/
│   ├── popup.html
│   ├── popup.js
│   └── popup.css
├── options/
│   ├── options.html
│   ├── options.js
│   └── options.css
├── onboarding/
│   ├── onboarding.html
│   ├── onboarding.js
│   └── onboarding.css
├── lib/
│   ├── storage.js
│   ├── crypto.js
│   └── time.js
└── assets/
    ├── icon-16.png
    ├── icon-48.png
    └── icon-128.png
```

### Verantwortlichkeiten

| Komponente | Aufgabe | Abhängigkeiten |
|---|---|---|
| `service-worker.js` | Tab-Fokus-Events abonnieren, Zeit akkumulieren, Limit prüfen, Block-Befehle senden, Passwörter verifizieren, periodischer 30s-Tick via `chrome.alarms` | `lib/storage.js`, `lib/crypto.js`, `lib/time.js`, `chrome.tabs`, `chrome.windows`, `chrome.alarms` |
| `content/overlay.js` | Auf "show-block"-Message reagieren, Fullscreen-Overlay in DOM injizieren, Countdown + Passwort-UI, MutationObserver gegen Re-Render durch IG-SPA, "verify-password"-Message senden | DOM, `chrome.runtime` |
| `popup/popup.js` | Storage lesen, Restzeit + heutige Nutzung + Wochen-Balken rendern, Link zu Options | `lib/storage.js`, `lib/time.js` |
| `options/options.js` | Limit ändern, Passwort ändern, Passwort-Reset (mit 5 Min Reibung), Daten-Export/Reset | `lib/storage.js`, `lib/crypto.js` |
| `onboarding/onboarding.js` | First-Run-Setup: dailyLimitMinutes + Passwort festlegen, `onboardingComplete = true` | `lib/storage.js`, `lib/crypto.js` |
| `lib/storage.js` | Wrapper über `chrome.storage.local`: Datum-Keyed Usage, 14-Tage-Retention-Cleanup, Default-Fallbacks | `chrome.storage.local`, `lib/time.js` |
| `lib/crypto.js` | PBKDF2-Hash + Verify via `crypto.subtle.deriveBits` | `crypto.subtle` |
| `lib/time.js` | Datum-Keys (YYYY-MM-DD lokal), Mitternachts-Boundary-Split, Wochen-Bucket-Berechnung | — |

## 4. Daten-Modell

Komplettes Layout in `chrome.storage.local`:

```js
{
  "onboardingComplete": true,

  "settings": {
    "dailyLimitMinutes": 30,
    "overrideDelaySeconds": 30,
    "overrideDurationMinutes": 10,
    "passwordHash": "<base64 PBKDF2 output>",
    "passwordSalt": "<base64 16-byte salt>"
  },

  "usage": {
    "2026-05-20": { "secondsUsed": 1247, "overrideCount": 1 },
    "2026-05-19": { "secondsUsed": 1800, "overrideCount": 2 }
    // Keys älter als 14 Tage werden beim Service-Worker-Start gelöscht
  },

  "activeOverride": {
    "expiresAt": 1747756800000   // Unix-ms; null wenn kein Override aktiv
  },

  "currentSession": {
    "startedAt": 1747756800000,
    "tabId": 42
    // null wenn IG aktuell nicht aktiv im fokussierten Fenster ist
  }
}
```

### Begründung der Schlüssel-Entscheidungen

- **Datum-Keyed Usage**: Mitternacht-Reset = neuer Datum-Key. Kein expliziter Reset-Job, der durch Service-Worker-Schlaf verpasst werden könnte.
- **`currentSession` persistiert**: Service Worker kann jederzeit einschlafen. Speichert man `startedAt` ins Storage bei jedem Aktiv-Übergang, lässt sich `elapsed` beim Inaktiv-Übergang robust nachrechnen.
- **`overrideCount` pro Tag**: Macht im Popup sichtbar, wie oft man heute den Override genutzt hat (sanfte Awareness).
- **14-Tage-Retention**: Popup zeigt nur "heute" + "diese Woche". Mehr Historie ist Datenballast.
- **`overrideDurationMinutes` als Setting** (nicht hardgecoded): Vereinfacht zukünftige Justierung, ohne ein Major-Refactor.

## 5. Datenfluss & State-Machine

### Service Worker — Event-Abonnements

```
chrome.tabs.onActivated         → recomputeActiveState()
chrome.tabs.onUpdated           → recomputeActiveState()  (nur bei URL-Change)
chrome.tabs.onRemoved           → recomputeActiveState()
chrome.windows.onFocusChanged   → recomputeActiveState()
chrome.alarms.onAlarm ("tick")  → recomputeActiveState() + checkLimitReached() + cleanupOldUsage()
```

Der `tick`-Alarm wird beim Worker-Start mit `periodInMinutes: 0.5` (30 Sekunden) registriert.

### `recomputeActiveState()` — Pseudocode

```
async function recomputeActiveState() {
  const window = await chrome.windows.getLastFocused({ populate: true });
  let isActive = false;
  let activeTabId = null;

  if (window && window.focused) {
    const activeTab = window.tabs.find(t => t.active);
    if (activeTab && isInstagramUrl(activeTab.url)) {
      isActive = true;
      activeTabId = activeTab.id;
    }
  }

  const state = await storage.get(['currentSession']);
  const session = state.currentSession;
  const now = Date.now();

  if (session && !isActive) {
    // war aktiv → inaktiv: akkumulieren
    await accumulateElapsed(session.startedAt, now);
    await storage.set({ currentSession: null });
  } else if (session && isActive && session.tabId !== activeTabId) {
    // Tab-zu-Tab innerhalb IG: nur tabId updaten, Session läuft weiter
    await storage.set({ currentSession: { ...session, tabId: activeTabId } });
  } else if (!session && isActive) {
    // war inaktiv → aktiv: Session starten
    await storage.set({ currentSession: { startedAt: now, tabId: activeTabId } });
  }
  // !session && !isActive → nichts zu tun
}
```

### `accumulateElapsed(startedAt, endedAt)`

Splittet bei Datumswechsel zwischen `startedAt` und `endedAt`:

```
function accumulateElapsed(startedAt, endedAt) {
  const startDate = localDateKey(startedAt);
  const endDate = localDateKey(endedAt);

  if (startDate === endDate) {
    addSecondsToUsage(startDate, (endedAt - startedAt) / 1000);
  } else {
    // Mitternacht zwischen Start und Ende: aufsplitten
    const midnight = localMidnightAfter(startedAt);
    addSecondsToUsage(startDate, (midnight - startedAt) / 1000);
    addSecondsToUsage(endDate, (endedAt - midnight) / 1000);
  }

  // Schutz gegen Endlos-Sessions nach Browser-Crash:
  // Wenn elapsed > 30 Minuten am Stück, capped auf 30 Min und log Warning
}
```

### `checkLimitReached()`

```
async function checkLimitReached() {
  const { settings, usage, activeOverride } = await storage.get([...]);
  const today = localDateKey(Date.now());
  const usedSeconds = usage[today]?.secondsUsed ?? 0;
  const limitSeconds = settings.dailyLimitMinutes * 60;

  const overrideActive = activeOverride?.expiresAt > Date.now();

  if (usedSeconds >= limitSeconds && !overrideActive) {
    const tabs = await chrome.tabs.query({ url: '*://*.instagram.com/*' });
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, { type: 'show-block' });
    }
    // Aktive Session beenden — Block-Screen zählt nicht zur Nutzungszeit
    await storage.set({ currentSession: null });
  }
}
```

### Override-Granted-Handler (Service Worker)

Wenn ein Override erfolgreich verifiziert wurde, passiert Folgendes atomar:

```
async function grantOverride(verifiedAt) {
  const settings = await storage.get('settings');
  const durationMs = settings.overrideDurationMinutes * 60 * 1000;
  const today = localDateKey(verifiedAt);

  await storage.set({
    activeOverride: { expiresAt: verifiedAt + durationMs },
    // overrideCount für heute erhöhen
    [`usage.${today}.overrideCount`]: prevCount + 1,
    // Session sofort wieder starten, damit Zeit ohne 30s-Lücke weiterzählt:
    currentSession: { startedAt: verifiedAt, tabId: tabIdFromMessage }
  });

  // Allen IG-Tabs sagen: Overlay weg
  const tabs = await chrome.tabs.query({ url: '*://*.instagram.com/*' });
  for (const tab of tabs) {
    chrome.tabs.sendMessage(tab.id, { type: 'override-granted' });
  }
}
```

### Override-Expired-Handler

Wird vom 30s-Tick ausgeführt:

```
async function checkOverrideExpired() {
  const { activeOverride } = await storage.get('activeOverride');
  if (activeOverride && activeOverride.expiresAt <= Date.now()) {
    await storage.set({ activeOverride: null });
    // checkLimitReached() läuft direkt danach im selben Tick und
    // blendet das Overlay wieder ein, falls usedSeconds >= limit
  }
}
```

### Override-Flow (Sequence)

```
Content Script              Service Worker                Storage
     │                            │                          │
     │   show-block (received)    │                          │
     │◀──────────────────────────▶│                          │
     │                            │                          │
     │   render Overlay           │                          │
     │   start 30s countdown      │                          │
     │                            │                          │
     │   User klickt "Weiter"     │                          │
     │   → Passwort-Feld zeigen   │                          │
     │                            │                          │
     │   verify-password(plain)   │                          │
     ├───────────────────────────▶│                          │
     │                            │   load salt + hash       │
     │                            ├─────────────────────────▶│
     │                            │◀─────────────────────────│
     │                            │                          │
     │                            │   PBKDF2(plain, salt)    │
     │                            │   compareConstTime(...)  │
     │                            │                          │
     │     [korrekt]              │                          │
     │   override-granted         │   activeOverride.expires │
     │◀───────────────────────────│   = now + 10*60*1000     │
     │                            │   overrideCount[today]++ │
     │   remove Overlay           │   broadcast to alle      │
     │                            │   IG-Tabs                │
     │                            │                          │
     │     [falsch]               │                          │
     │   password-wrong           │                          │
     │◀───────────────────────────│                          │
     │   show "falsch" + reset    │                          │
```

## 6. Sicherheit

### Passwort-Hashing

- **Algorithmus:** PBKDF2 via `crypto.subtle.deriveBits`
- **Salt:** 16 Byte aus `crypto.getRandomValues`, base64-encoded
- **Iterations:** 250.000
- **Hash:** SHA-256, 32 Byte Output, base64-encoded
- **Vergleich:** Const-Time-Vergleich (Byte-für-Byte mit XOR-Akkumulator) gegen Timing-Attacken — auch wenn lokaler Angriff hier praktisch irrelevant ist, gilt das als Best Practice.
- **Klartext-Lebensdauer:** Passwort lebt nur als String-Variable im Service Worker während des Verify-Calls, wird danach überschrieben (`plain = ''`) und nie geloggt oder persistiert.

### Content-Security

- **Kein `innerHTML` mit User-Input** im Overlay. Aller dynamischer Text wird via `textContent` gesetzt. ESLint-Plugin `no-unsanitized` erzwingt das.
- **Keine Remote-Skripte** im manifest.json (`content_security_policy` bleibt auf MV3-Default, der `unsafe-eval` und Remote-Scripts blockiert).

### Permissions im manifest.json

Minimal-Set:

```json
{
  "permissions": ["storage", "tabs", "alarms"],
  "host_permissions": ["*://*.instagram.com/*"]
}
```

Begründung:
- `storage` — für `chrome.storage.local`
- `tabs` — Tab-Events + `chrome.tabs.query`/`sendMessage`
- `alarms` — für 30s-Tick
- `host_permissions` auf instagram.com — für Content-Script-Injektion

`activeTab` ist nicht nötig, da wir permanente Tab-URL-Reads brauchen, nicht nur bei User-Klick.

## 7. Edge Cases & Fehlerverhalten

| Szenario | Verhalten |
|---|---|
| Service Worker schläft mitten in Session ein | `currentSession.startedAt` ist persistiert; nächste Event-Wake oder 30s-Tick rechnet `elapsed` korrekt auf |
| Browser stürzt ab mit aktiver Session | Beim Start: `currentSession` existiert, aber Tab existiert nicht mehr → akkumuliere (cap auf max. 30 Min), nulle Session |
| User wechselt zwischen zwei IG-Tabs | Session läuft weiter, nur `tabId` wird upgedated. Keine Session-Reset. |
| Mehrere Chrome-Fenster, IG in beiden | Nur fokussiertes Fenster zählt. `chrome.windows.onFocusChanged` ist Source of Truth. |
| Mitternacht während aktiver Session | `accumulateElapsed` splittet auf zwei Datum-Keys auf |
| User vergisst Passwort | Options-Page: "Passwort zurücksetzen" mit 5 Min Reibung (Bestätigungsseite mit Countdown), dann neues Passwort setzen |
| Instagram in Inkognito | Bewusst nicht supportet. Extension Standard-mäßig in Inkognito deaktiviert. |
| User deinstalliert Extension | Akzeptiertes Risiko. Ziel ist Reibung, nicht Gefängnis. |
| `dailyLimitMinutes` invalid (0/negativ/>480) | Onboarding + Options validieren Eingabe; Storage-Layer Default-Fallback auf 30 |
| Mehrere offene Block-Overlays | Override broadcastet "override-granted" an alle IG-Tabs → alle Overlays verschwinden |
| Instagram-DOM-Re-Render (SPA-Routing) | MutationObserver im Content Script prüft Overlay-Präsenz, re-injiziert bei Bedarf |
| Override läuft während aktiver Nutzung ab | 30s-Tick prüft `activeOverride.expiresAt`, blendet Block-Overlay wieder ein wenn Limit noch überschritten |

## 8. Testing

### Unit-Tests (`lib/`)

**Tooling:** Vitest mit `vi.mock('chrome', ...)` für Chrome-API-Stubs.

- `lib/time.js`
  - Mitternacht-Split: `accumulateElapsed`-Boundary-Cases um 23:59:30 → 00:00:30
  - Wochen-Bucket: korrekte 7-Tage-Aggregation aus Datum-Keys
  - `localDateKey()` respektiert lokale Zeitzone
- `lib/storage.js`
  - 14-Tage-Retention: alte Keys werden entfernt
  - Default-Fallbacks bei fehlenden Storage-Keys
  - Datum-Keyed Reads/Writes atomar
- `lib/crypto.js`
  - Hash + Verify Round-Trip mit korrektem Passwort → true
  - Verify mit falschem Passwort → false
  - Zwei Aufrufe mit gleichem Passwort liefern unterschiedliche Salts

### Background-Logic-Tests

Mocking von `chrome.tabs`, `chrome.windows`, `chrome.alarms`, `chrome.storage`.

- `recomputeActiveState()`: alle 4 Übergangs-Fälle der "war × ist"-Matrix
- Tab-zu-Tab innerhalb IG → keine Session-Reset
- Multi-Window: nur fokussiertes Fenster zählt
- `checkLimitReached()`:
  - Triggert Block bei Überschreitung ohne aktiven Override
  - Triggert NICHT bei aktivem Override
  - Triggert NICHT unter Limit
- Override-Flow:
  - Passwort-Verify mit korrektem PW → `activeOverride` gesetzt, `overrideCount++`
  - Passwort-Verify mit falschem PW → State unverändert
  - `activeOverride.expiresAt` korrekt = `now + 10 * 60 * 1000`
- Edge Cases:
  - Crash-Recovery: hängengebliebene `currentSession` mit nicht-existentem Tab wird sauber aufgeräumt
  - Mitternacht-Split: Session über Mitternacht splittet Sekunden korrekt
  - Endlos-Session-Cap bei >30 Min am Stück

### Manuelles Smoke-Test (`docs/MANUAL-TEST.md`)

1. Onboarding: Limit (5 Min für Test) + Passwort setzen → `onboardingComplete = true`
2. instagram.com öffnen, Tab im Vordergrund → Popup zeigt Zeit aufsteigend (~ 30s Tick-Granularität)
3. Tab in Hintergrund / anderen Tab fokussieren → Popup-Zeit bleibt stehen
4. Limit erreichen → Block-Overlay erscheint sofort
5. Overlay: 30s Countdown läuft → "Weiter"-Button wird klickbar → Passwort-Feld erscheint
6. Falsches Passwort → "falsch" sichtbar, Feld reset, Overlay bleibt
7. Korrektes Passwort → Overlay verschwindet, IG nutzbar
8. Popup: `overrideCount` heute = 1
9. 10 Min warten → Overlay erscheint wieder (sofern Session weiterlief und Limit noch erreicht)
10. Multi-Tab: zweiter IG-Tab → auch dort Overlay
11. Override in Tab A → Overlay verschwindet in Tab A UND Tab B
12. Options → "Passwort zurücksetzen" → 5 Min Reibungs-Countdown → neues Passwort
13. Künstlicher Browser-Restart mit aktiver Session → kein Datenverlust beim nächsten IG-Besuch

### Tooling

- **Build:** Kein Bundler. Plain ES Modules (`type: "module"` im manifest für Service Worker, `<script type="module">` für UI-Surfaces).
- **Linting:** ESLint + `eslint-plugin-no-unsanitized` + `eslint-config-prettier`.
- **Type-Check:** JSDoc-Annotationen + `tsc --noEmit --checkJs` als optionaler Pre-Commit-Check.
- **Test-Runner:** Vitest (schnell, Jest-kompatibel, ES-Module-nativ).

## 9. Bewusst nicht im Scope (YAGNI)

- Sync zwischen Geräten (`chrome.storage.sync` würde Konflikt-Resolution erfordern; lokal-only ist genug)
- Wochenstatistik im Detail (Histogramm pro Stunde, Durchschnittswerte etc.) — der einfache Balken pro Wochentag reicht
- Sound/Notification beim Limit (Browser-Benachrichtigungen sind nervig, das Overlay ist klar genug)
- Custom Block-Page-Designs / Whitelisting bestimmter IG-Sub-URLs
- Statistik-Export als CSV / Datenanalyse-Features
- Übersetzung in andere Sprachen (UI: Deutsch only, da Personal-Use)
- Andere Browser (Firefox, Edge, Safari)
- Andere Webseiten als Instagram

## 10. Konkrete Defaults (Implementation-relevant)

- **Icons:** Einfache Platzhalter (1-Buchstaben-Logo "i⏱" auf Solid-Color-Background) in den drei Größen 16/48/128 px. Final-Design ist nicht launch-relevant.
- **Overlay-Styling:** Vollflächiger Overlay mit `position: fixed; inset: 0; z-index: 2147483647; background: rgba(15, 15, 20, 0.96); backdrop-filter: blur(8px);`. Zentrierte Card (`max-width: 480px`, weißer Text, System-Font-Stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`). Akzentfarbe `#E1306C` (Instagram-Pink) für Buttons/Countdown.
- **Test-Coverage:** Keine harten Schwellwerte erzwungen (Personal-Projekt). Ziel ist, dass alle in Sektion 8 aufgelisteten Tests existieren und grün laufen.
