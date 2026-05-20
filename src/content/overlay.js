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
    'Du hast dein heutiges Instagram-Limit aufgebraucht. Warte den Countdown ab und gib dein Passwort ein, um 10 Minuten zusaetzlich freizuschalten.';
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
          response && response.reason === 'no-password-set'
            ? 'Kein Passwort gesetzt. Oeffne die Optionen.'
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
  document.documentElement.style.overflow = 'hidden';

  if (!mutationObserver) {
    mutationObserver = new MutationObserver(() => {
      if (overlayShown && !document.getElementById(OVERLAY_ID)) {
        const replacement = buildOverlay();
        document.documentElement.appendChild(replacement);
      }
    });
    mutationObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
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
  if (msg && msg.type === 'show-block') {
    showOverlay();
  } else if (msg && msg.type === 'override-granted') {
    hideOverlay();
  }
});

// On script load, ask service worker to recompute (page reload case)
chrome.runtime.sendMessage({ type: 'recompute' }).catch(() => {
  // Service worker not ready yet - fine, it will message us via show-block
});
