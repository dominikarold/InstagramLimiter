# Instagram Limiter

Chrome MV3 Extension, die instagram.com auf eine taegliche Minutenzahl limitiert. Bei Erreichen des Limits erscheint ein Block-Overlay mit zweistufigem Override (30 Sekunden Wartezeit + Passwort, 10 Minuten Freischaltung).

## Installation (lokal, als unpacked extension)

1. Repo clonen oder herunterladen.
2. Dependencies installieren und Tests laufen lassen:

   ```bash
   npm install
   npm test
   ```

3. Chrome oeffnen, `chrome://extensions/`, "Entwicklermodus" rechts oben aktivieren.
4. "Entpackte Erweiterung laden", den `src/`-Ordner dieses Projekts auswaehlen.
5. Beim ersten Start oeffnet sich automatisch das Onboarding. Lege dein Limit und Passwort fest.

## Bedienung

- Klick auf das Extension-Icon: Popup zeigt Restzeit, heutige Nutzung, Wochen-Uebersicht.
- Klick auf das Zahnrad im Popup: Optionen (Limit aendern, Passwort aendern, Reset).
- Bei Limit-Erreichen erscheint auf instagram.com ein Overlay. Warte 30 Sek, gib das Passwort ein, 10 Minuten Freischaltung.

## Entwicklung

- `npm test` - Vitest Unit-Tests
- `npm run test:watch` - Watch-Modus
- `npm run lint` - ESLint

Spec: [`docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md`](docs/superpowers/specs/2026-05-20-instagram-limiter-extension-design.md)

Manual-Test-Checkliste: [`docs/MANUAL-TEST.md`](docs/MANUAL-TEST.md)

## Lizenz

Private/Personal use.
