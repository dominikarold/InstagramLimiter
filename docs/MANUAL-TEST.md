# Manual Smoke Test

Diese Checkliste manuell durchlaufen nach jedem Refactor des Service Workers oder Content Scripts.

## Setup

1. `npm test` - alle Unit-Tests gruen.
2. Extension in Chrome als unpacked extension laden (`src/`-Ordner).
3. Falls Onboarding-Tab nicht automatisch oeffnet: in `chrome://extensions/`, "Details", "Optionen" oder Extension neu laden.

## Tests

### A. Onboarding
- [ ] Onboarding-Form erscheint nach Erstinstallation
- [ ] Limit < 1 oder > 480 wird abgelehnt
- [ ] Passwort < 4 Zeichen wird abgelehnt
- [ ] Nicht-uebereinstimmende Passwoerter werden abgelehnt
- [ ] Erfolgreich gesetzt: Bestaetigungs-Screen

### B. Tracking (Limit = 2 Min fuer diesen Test setzen)
- [ ] instagram.com oeffnen, Tab im Vordergrund: Popup zeigt "Genutzt" steigend (30s Granularitaet)
- [ ] Tab in Hintergrund: "Genutzt" bleibt stehen
- [ ] Anderen IG-Tab fokussieren: Zaehler laeuft weiter
- [ ] Chrome-Fenster minimieren: Zaehler stoppt

### C. Block-Overlay
- [ ] Limit erreichen: Overlay erscheint sofort (oder spaetestens nach 30s-Tick)
- [ ] 30s-Countdown laeuft korrekt herunter
- [ ] "Weiter"-Button erst nach Ablauf klickbar
- [ ] Passwort-Feld erscheint nach Klick
- [ ] Falsches Passwort: Fehlertext, Feld zuruecksetzbar
- [ ] Korrektes Passwort: Overlay verschwindet
- [ ] Popup zeigt Override-Counter +1
- [ ] Nach 10 Min: Overlay erscheint wieder

### D. Multi-Tab
- [ ] Zwei IG-Tabs gleichzeitig: Overlay in beiden
- [ ] Override in Tab A: Overlay verschwindet in Tab A und Tab B

### E. Options
- [ ] Limit-Form: neuer Wert wird gespeichert
- [ ] Passwort-Change: korrektes altes Passwort + neues: Erfolg
- [ ] Passwort-Change: falsches altes Passwort: Fehler
- [ ] Passwort-Reset: 5-Min-Countdown laeuft, dann Prompt fuer neues Passwort
- [ ] "Alles loeschen": Onboarding startet beim naechsten Laden neu

### F. Edge Cases
- [ ] Browser-Restart mit aktiver Session: kein Datenverlust, Tracking laeuft weiter
- [ ] Mitternacht ueberschreiten (Systemzeit umstellen fuer Test): Limit ist resettet
- [ ] Extension via chrome://extensions/ deaktivieren und wieder aktivieren: State bleibt

## Bekannte Nicht-Features

- Inkognito wird nicht supportet (Extension dort deaktiviert).
- Deinstallation umgeht alle Limits - das ist by design.
