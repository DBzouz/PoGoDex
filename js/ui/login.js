// Écran de connexion (mode Supabase) : e-mail + mot de passe, lien magique, ou compte Google.
// Le bouton Google n'apparaît que si le fournisseur est activé dans le projet Supabase.
import { esc, userMessage } from './dom.js';

/**
 * @param {HTMLElement} root
 * @param {{ auth: ReturnType<typeof import('../auth.js').createAuth>, error?: string,
 *           onSignedIn?: () => void }} ctx
 */
export function renderLogin(root, { auth, error, onSignedIn }) {
  root.innerHTML = `
    <section class="login" aria-labelledby="login-title">
      <h1 id="login-title">Connexion</h1>
      <p>Tes collections sont enregistrées en ligne, pour les retrouver sur ton téléphone
        et ton ordinateur.</p>
      <div class="login-google" data-ref="google" hidden>
        <a class="btn btn-google" data-ref="google-link" href="#">
          <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l8 6.2C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.3 5.7c4.3-4 7-9.9 7-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.7 2.3-8.6 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>
          Continuer avec Google
        </a>
        <p class="login-or"><span>ou avec ton e-mail</span></p>
      </div>
      <form class="login-form" novalidate>
        <div class="field">
          <label for="login-email">Adresse e-mail</label>
          <input id="login-email" name="email" type="email" autocomplete="username" inputmode="email"
            required aria-describedby="login-status">
        </div>
        <div class="field">
          <label for="login-password">Mot de passe</label>
          <input id="login-password" name="password" type="password" autocomplete="current-password"
            aria-describedby="login-password-hint login-status">
          <p class="hint" id="login-password-hint">Pas encore de mot de passe ? Reçois un lien ci-dessous, puis crée-le dans « Compte ».</p>
        </div>
        <button type="submit" class="btn btn-primary">Se connecter</button>
        <p class="login-or"><span>ou sans mot de passe</span></p>
        <button type="button" class="btn" data-action="link">Recevoir un lien par e-mail</button>
        <button type="button" class="btn btn-ghost login-forgot" data-action="forgot">Mot de passe oublié ?</button>
      </form>
      <p class="login-status${error ? ' is-error' : ''}" id="login-status" role="status">${esc(error ?? '')}</p>
    </section>`;

  const form = root.querySelector('form');
  const emailInput = form.elements.namedItem('email');
  const passwordInput = form.elements.namedItem('password');
  const buttons = form.querySelectorAll('button');
  const status = root.querySelector('#login-status');
  const show = (msg, isError = false) => {
    status.textContent = msg;
    status.classList.toggle('is-error', isError);
  };
  const here = () => location.origin + location.pathname;

  /** E-mail saisi et valide, sinon null (avec un message). */
  function readEmail() {
    const email = emailInput.value.trim();
    if (!email || !emailInput.checkValidity()) {
      show('Entre une adresse e-mail valide.', true);
      emailInput.focus();
      return null;
    }
    return email;
  }

  /** Désactive les boutons pendant l'appel, affiche l'erreur éventuelle. */
  async function busy(message, task) {
    buttons.forEach((b) => { b.disabled = true; });
    show(message);
    try {
      await task();
    } catch (err) {
      show(userMessage(err), true);
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const email = readEmail();
    if (!email) return;
    if (!passwordInput.value) {
      show('Entre ton mot de passe, ou reçois plutôt un lien par e-mail.', true);
      passwordInput.focus();
      return;
    }
    busy('Connexion…', async () => {
      await auth.signInWithPassword(email, passwordInput.value);
      show('Connecté.');
      onSignedIn?.();
    });
  });

  form.querySelector('[data-action="link"]').addEventListener('click', () => {
    const email = readEmail();
    if (!email) return;
    busy('Envoi du lien…', async () => {
      await auth.sendMagicLink(email, here());
      show(`Lien envoyé à ${email}. Ouvre cet e-mail SUR CET APPAREIL et touche le lien : la connexion se fait dans le navigateur qui l'ouvre. Le lien ne sert qu'une fois.`);
    });
  });

  form.querySelector('[data-action="forgot"]').addEventListener('click', () => {
    const email = readEmail();
    if (!email) return;
    busy('Envoi…', async () => {
      await auth.sendPasswordReset(email, here());
      show(`Si un compte existe pour ${email}, un e-mail vient de partir. Ouvre son lien (sur ordinateur, c'est le plus simple) : l'app te demandera ton nouveau mot de passe.`);
    });
  });

  emailInput.focus();

  // Bouton Google : affiché seulement si le projet l'a activé (sinon le clic mènerait à une erreur).
  auth.providers?.().then((p) => {
    if (!p.google) return;
    root.querySelector('[data-ref="google-link"]').href = auth.oauthUrl('google', here());
    root.querySelector('[data-ref="google"]').hidden = false;
  });
}
