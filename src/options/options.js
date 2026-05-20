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
    setStatus(status, 'Neue Passwoerter stimmen nicht ueberein.', 'err');
    return;
  }
  if (next.length < 4) {
    setStatus(status, 'Passwort zu kurz.', 'err');
    return;
  }

  const settings = await getSettings();
  if (!settings.passwordHash || !settings.passwordSalt) {
    setStatus(status, 'Kein Passwort gesetzt - nutze Onboarding.', 'err');
    return;
  }
  const ok = await verifyPassword(current, settings.passwordSalt, settings.passwordHash);
  if (!ok) {
    setStatus(status, 'Aktuelles Passwort falsch.', 'err');
    return;
  }
  const { salt, hash } = await hashPassword(next);
  await setSettings({ passwordSalt: salt, passwordHash: hash });
  setStatus(status, 'Passwort geaendert.', 'ok');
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
          setStatus(status, 'Passwort zurueckgesetzt.', 'ok');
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
  if (!confirm('Wirklich alle Daten loeschen?')) return;
  await resetAllData();
  alert('Alles geloescht. Lade die Extension neu, um das Onboarding zu starten.');
});

init();
