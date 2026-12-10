/**
 * ui.js — small reusable UI helpers (toast messages, modal confirm).
 * Sound lives in js/audio.js (SoundManager + MusicEngine) — this file no
 * longer defines any audio code so there is exactly ONE sound system.
 */

function showToast(message, ms = 2600) {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 300);
  }, ms);
}

function confirmDialog(message) {
  return window.confirm(message);
}

if (typeof window !== 'undefined') {
  window.showToast = showToast;
  window.confirmDialog = confirmDialog;
}
