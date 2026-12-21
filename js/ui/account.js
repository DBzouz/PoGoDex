// Fenêtre « Compte » (mode Supabase) : e-mail connecté, mot de passe, déconnexion, suppression.
import { esc, userMessage } from './dom.js';

/**
 * @param {{ auth: ReturnType<typeof import('../auth.js').createAuth>, minLength: number,
 *           onSignOut: () => void, onDeleteAccount: () => void, recovery?: boolean }} ctx
 *   recovery : ouverte après un lien « mot de passe oublié », pour en choisir un nouveau.
 */
export function openAccount({ auth, minLength, onSignOut, onDeleteAccount, recovery = false }) {
  const dlg = /** @type {HTMLDialogElement} */ (document.getElementById('account-dialog'));
  dlg.innerHTML = `
    <form method="dialog" novalidate>
      <h2 id="account-title">Compte</h2>
      <p>Connecté : <strong>${esc(auth.email ?? 'compte Supabase')}</strong></p>
      <fieldset>
        <legend>${recovery ? 'Choisis ton nouveau mot de passe' : 'Mot de passe'}</legend>
        <p class="hint" id="pw-hint">Il te permet de te connecter sans lien e-mail, par exemple dans l'app
          ajoutée à l'écran d'accueil de l'iPhone. Au moins ${minLength} caractères.</p>
        <div class="field">
          <label for="pw-new">Nouveau mot de passe</label>
          <input id="pw-new" name="password" type="password" autocomplete="new-password"
            minlength="${minLength}" aria-describedby="pw-hint pw-status">
        </div>
        <div class="field">
          <label for="pw-confirm">Confirme-le</label>
          <input id="pw-confirm" name="confirm" type="password" autocomplete="new-password" aria-describedby="pw-status">
        </div>
        <input type="hidden" name="username" autocomplete="username" value="${esc(auth.email ?? '')}">
        <button type="button" class="btn btn-primary" data-action="save">Enregistrer le mot de passe</button>
        <p class="login-status" id="pw-status" role="status"></p>
      </fieldset>
      <fieldset class="danger-zone">
        <legend>Supprimer mon compte</legend>
        <p class="hint">Efface tout de suite ton e-mail, ton mot de passe, tes collections et tes coches.
          C'est définitif : pense à « Exporter » une sauvegarde avant si tu veux les garder.
          <a href="#/donnees" data-action="privacy">Données personnelles</a></p>
        <button type="button" class="btn btn-danger" data-action="delete">Supprimer mon compte…</button>
      </fieldset>
      <div class="dialog-actions">
        <button type="button" class="btn btn-danger" data-action="signout">Se déconnecter</button>
        <button type="submit" class="btn" value="close">Fermer</button>
      </div>
    </form>`;

  const form = dlg.querySelector('form');
  const pw = form.elements.namedItem('password');
  const confirm = form.elements.namedItem('confirm');
  const save = form.querySelector('[data-action="save"]');
  const status = dlg.querySelector('#pw-status');
  const show = (msg, isError = false) => {
    status.textContent = msg;
    status.classList.toggle('is-error', isError);
  };

  async function savePassword() {
    if (pw.value.length < minLength) {
      show(`Au moins ${minLength} caractères.`, true);
      pw.focus();
      return;
    }
    if (pw.value !== confirm.value) {
      show('Les deux mots de passe ne sont pas identiques.', true);
      confirm.focus();
      return;
    }
    save.disabled = true;
    show('Enregistrement…');
    try {
      await auth.updatePassword(pw.value);
      pw.value = confirm.value = '';
      show('Mot de passe enregistré. Tu peux maintenant te connecter avec ton e-mail et ce mot de passe.');
    } catch (err) {
      show(userMessage(err), true);
    } finally {
      save.disabled = false;
    }
  }

  save.addEventListener('click', savePassword);
  // Entrée dans un champ : enregistre au lieu de fermer la fenêtre.
  form.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.matches('input[type="password"]')) {
      ev.preventDefault();
      savePassword();
    }
  });
  form.querySelector('[data-action="delete"]').addEventListener('click', () => {
    dlg.close();
    onDeleteAccount();
  });
  form.querySelector('[data-action="privacy"]').addEventListener('click', () => dlg.close());
  form.querySelector('[data-action="signout"]').addEventListener('click', () => {
    dlg.close();
    onSignOut();
  });

  dlg.showModal();
  if (recovery) pw.focus();
}
