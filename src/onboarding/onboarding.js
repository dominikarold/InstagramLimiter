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
    errorDiv.textContent = 'Passwoerter stimmen nicht ueberein.';
    return;
  }

  const { salt, hash } = await hashPassword(password);
  await setSettings({
    dailyLimitMinutes: limit,
    passwordSalt: salt,
    passwordHash: hash,
  });
  await markOnboardingComplete();

  const card = document.querySelector('.card');
  card.textContent = '';
  const h1 = document.createElement('h1');
  h1.textContent = 'Fertig.';
  const p = document.createElement('p');
  p.textContent = `Dein Tageslimit ist auf ${limit} Minuten gesetzt. Du kannst dieses Fenster jetzt schliessen.`;
  card.append(h1, p);
});
