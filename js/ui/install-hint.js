// Carte « Installer l'application » : sur téléphone, dans le navigateur, explique comment
// ajouter PoGoDex à l'écran d'accueil. Jamais affichée dans l'app déjà installée.

const DISMISS_KEY = 'pogodex:install-hint';
/** Après « Plus tard », la carte revient au bout de 14 jours. */
const SNOOZE_DAYS = 14;

/**
 * Quel mode d'emploi montrer ? 'ios', 'android', ou null (ordinateur, app déjà installée).
 * Fonction pure, pour pouvoir la tester avec de faux navigateurs.
 * @param {{ ua: string, platform?: string, maxTouchPoints?: number, standalone?: boolean }} nav
 */
export function installPlatform({ ua, platform = '', maxTouchPoints = 0, standalone = false }) {
  if (standalone) return null;
  // Android d'abord : le nom d'appareil d'Android peut ressembler à celui d'un Mac tactile.
  if (/Android/.test(ua)) return 'android';
  // Les iPad récents se présentent comme un Mac : on les reconnaît à l'écran tactile.
  if (/iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios';
  return null;
}

// Android/Chrome propose sa propre fenêtre d'installation : on la garde pour notre bouton.
// L'événement peut arriver très tôt, d'où l'écoute dès le chargement du module.
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  deferredPrompt = ev;
  document.querySelector('[data-action="install-now"]')?.removeAttribute('hidden');
});
window.addEventListener('appinstalled', () => document.querySelector('.install-hint')?.remove());

function snoozed(storage) {
  try {
    const until = Number(storage.getItem(DISMISS_KEY));
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

const SHARE_ICON = `<svg class="inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>`;

const STEPS = {
  ios: [
    `Touche le bouton <strong>Partager</strong> ${SHARE_ICON} de Safari. S'il n'est pas visible, il est dans le menu <strong>«&nbsp;•••&nbsp;»</strong>.`,
    'Fais défiler et choisis <strong>«&nbsp;Sur l\'écran d\'accueil&nbsp;»</strong>.',
    'Touche <strong>«&nbsp;Ajouter&nbsp;»</strong> pour confirmer.',
  ],
  android: [
    'Ouvre le menu <strong>⋮</strong> de Chrome, en haut à droite.',
    'Choisis <strong>«&nbsp;Ajouter à l\'écran d\'accueil&nbsp;»</strong> ou <strong>«&nbsp;Installer l\'application&nbsp;»</strong>.',
    'Touche <strong>«&nbsp;Installer&nbsp;»</strong> pour confirmer.',
  ],
};

/** Mode d'emploi pour ce navigateur ('ios', 'android' ou null). */
const currentPlatform = (nav) => installPlatform({
  ua: nav.userAgent, platform: nav.platform, maxTouchPoints: nav.maxTouchPoints,
  standalone: matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
});

/**
 * Affiche la carte si c'est utile.
 * @param {{ remote: boolean, storage?: Storage, nav?: Navigator, force?: boolean }} ctx
 *   remote : l'app est en ligne, il faudra donc se reconnecter dans l'app installée.
 *   force : demandée par le lien du bas de page, donc affichée même après « Plus tard ».
 */
export function maybeShowInstallHint({ remote, storage = localStorage, nav = navigator, force = false }) {
  const platform = currentPlatform(nav);
  const existing = document.querySelector('.install-hint');
  if (existing && force) existing.querySelector('.install-close').focus();
  if (!platform || existing || (!force && snoozed(storage))) return false;

  const card = document.createElement('aside');
  card.className = 'install-hint';
  card.setAttribute('aria-labelledby', 'install-title');
  card.innerHTML = `
    <div class="install-head">
      <img src="icons/apple-touch-icon.png" alt="" width="48" height="48">
      <div>
        <h2 id="install-title">Installer l'application</h2>
        <p>Ajoute PoGoDex à ton écran d'accueil pour l'ouvrir comme une vraie app, en plein écran.</p>
      </div>
      <button type="button" class="icon-btn install-close" data-action="install-later" aria-label="Fermer">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div class="install-steps">
      <h3>Ajoute PoGoDex à ton écran d'accueil</h3>
      <ol>${STEPS[platform].map((s) => `<li>${s}</li>`).join('')}</ol>
      ${remote ? `<p class="hint">Ensuite, ouvre PoGoDex depuis son icône et connecte-toi une fois dedans :
        l'app installée ne partage pas la connexion du navigateur.</p>` : ''}
    </div>
    <div class="install-actions">
      <button type="button" class="btn btn-primary" data-action="install-now" ${platform === 'android' && deferredPrompt ? '' : 'hidden'}>Installer</button>
      <button type="button" class="btn" data-action="install-later">Plus tard</button>
    </div>`;

  const close = () => {
    try { storage.setItem(DISMISS_KEY, String(Date.now() + SNOOZE_DAYS * 864e5)); } catch {}
    card.remove();
  };
  card.querySelectorAll('[data-action="install-later"]').forEach((b) => b.addEventListener('click', close));
  card.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
  card.querySelector('[data-action="install-now"]').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') card.remove();
  });

  document.body.append(card);
  // Ouverte à la demande : le focus va dans la carte (lecteur d'écran, clavier).
  if (force) card.querySelector('.install-close').focus();
  return true;
}

/**
 * Lien permanent du bas de page « Installer sur l'écran d'accueil » : rouvre la carte,
 * même après « Plus tard ». Visible seulement dans le navigateur d'un téléphone.
 */
export function setupInstallLink({ remote, nav = navigator }) {
  const footer = document.getElementById('install-footer');
  if (!footer || !currentPlatform(nav)) return false;
  footer.hidden = false;
  footer.querySelector('button').addEventListener('click', () => maybeShowInstallHint({ remote, nav, force: true }));
  window.addEventListener('appinstalled', () => { footer.hidden = true; });
  return true;
}
