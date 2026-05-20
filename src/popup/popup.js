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
    document.getElementById('status').textContent = 'Setup unvollstaendig';
  }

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
