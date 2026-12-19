// Écran de connexion (mode Supabase) : compte Google, ou lien magique envoyé par e-mail.
// Le bouton Google n'apparaît que si le fournisseur est activé dans le projet Supabase.
import { esc, userMessage } from './dom.js';

/**
 * @param {HTMLElement} root
 * @param {{ auth: ReturnType<typeof import('../auth.js').createAuth>, error?: string }} ctx
 */
export function renderLogin(root, { auth, error }) {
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
        <p class="login-or"><span>ou par e-mail</span></p>
      </div>
      <p>Entre ton e-mail : tu recevras un lien pour te connecter, sans mot de passe.</p>
      <form class="login-form" novalidate>
        <div class="field">
          <label for="login-email">Adresse e-mail</label>
          <input id="login-email" name="email" type="email" autocomplete="email" inputmode="email"
            required aria-describedby="login-status">
        </div>
        <button type="submit" class="btn btn-primary">Recevoir le lien</button>
      </form>
      <p class="login-status${error ? ' is-error' : ''}" id="login-status" role="status">${esc(error ?? '')}</p>
    </section>`;

  const form = root.querySelector('form');
  const input = form.elements.namedItem('email');
  const button = form.querySelector('button');
  const status = root.querySelector('#login-status');
  const show = (msg, isError = false) => {
    status.textContent = msg;
    status.classList.toggle('is-error', isError);
  };

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = input.value.trim();
    if (!input.checkValidity() || !email) {
      show('Entre une adresse e-mail valide.', true);
      input.focus();
      return;
    }
    button.disabled = true;
    show('Envoi du lien…');
    try {
      await auth.sendMagicLink(email, location.origin + location.pathname);
      show(`Lien envoyé à ${email}. Ouvre cet e-mail SUR CET APPAREIL et touche le lien : la connexion se fait dans le navigateur qui l'ouvre. Le lien ne sert qu'une fois.`);
    } catch (err) {
      show(userMessage(err), true);
    } finally {
      button.disabled = false;
    }
  });
  input.focus();

  // Bouton Google : affiché seulement si le projet l'a activé (sinon le clic mènerait à une erreur).
  auth.providers?.().then((p) => {
    if (!p.google) return;
    root.querySelector('[data-ref="google-link"]').href = auth.oauthUrl('google', location.origin + location.pathname);
    root.querySelector('[data-ref="google"]').hidden = false;
  });
}
