// Petits utilitaires d'interface, sans dépendance.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Échappe une valeur avant de l'insérer dans du HTML (noms saisis par l'utilisateur). */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Icône Poké Ball colorée par la variable CSS --c. */
export const ballIcon = (extraClass = '') => `
  <svg class="ball ${extraClass}" viewBox="0 0 24 24" aria-hidden="true">
    <path class="top" d="M2.2 12a9.8 9.8 0 0 1 19.6 0z"/>
    <path class="bottom" d="M2.2 12a9.8 9.8 0 0 0 19.6 0z"/>
    <line x1="2.2" y1="12" x2="21.8" y2="12"/>
    <circle class="center" cx="12" cy="12" r="3"/>
  </svg>`;

export const formatDex = (n) => `#${String(n).padStart(4, '0')}`;

/** Normalise pour la recherche : insensible à la casse et aux accents. */
export const normalize = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/**
 * Affiche une notification éphémère. Les erreurs sont annoncées immédiatement aux lecteurs d'écran.
 * action : bouton dans la notification (ex. « Annuler »), qui la ferme une fois touché.
 * @param {string} message
 * @param {{ error?: boolean, duration?: number, action?: { label: string, onClick: () => void } }} [opts]
 */
export function toast(message, { error = false, duration = 3500, action } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast${error ? ' toast-error' : ''}${action ? ' toast-action' : ''}`;
  if (error) el.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = action.label;
    btn.addEventListener('click', () => { el.remove(); action.onClick(); });
    el.append(btn);
  }
  box.append(el);
  // Un message avec action reste plus longtemps : le temps de lire et de réagir.
  setTimeout(() => el.remove(), error ? duration * 1.6 : action ? Math.max(duration, 6000) : duration);
  return el;
}

/** Message d'erreur affichable, quelle que soit l'origine de l'erreur. */
export function userMessage(err) {
  if (err?.name === 'StorageError') return err.message;
  console.error(err);
  return 'Une erreur inattendue est survenue.';
}

/** Image de repli si un sprite ne charge pas (hors ligne, URL cassée). */
export const FALLBACK_SPRITE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="34" fill="none" stroke="#9aa1ad" stroke-width="4" stroke-dasharray="6 6"/><text x="48" y="58" text-anchor="middle" font-family="sans-serif" font-size="30" fill="#9aa1ad">?</text></svg>',
)}`;
