// Dialogues natifs <dialog> : gestion du focus, touche Échap et fond inclus par le navigateur.
import { COLLECTION_TYPES, PURIFIED_OPTION_TYPES, REGIONAL_OPTION_TYPES, VARIANT_OPTION_TYPES, defaultName, entriesFor, makeCollection } from '../domain/collections.js';
import { esc, ballIcon } from './dom.js';

/**
 * Ouvre le dialogue de création. Résout avec la collection à créer, ou null si annulé.
 * @returns {Promise<import('../storage/adapter.js').Collection|null>}
 */
export function askNewCollection() {
  const dlg = /** @type {HTMLDialogElement} */ (document.getElementById('create-dialog'));
  dlg.innerHTML = `
    <form method="dialog" novalidate>
      <h2 id="create-title">Nouvelle collection</h2>
      <fieldset>
        <legend>Type</legend>
        <div class="type-grid">
          ${Object.entries(COLLECTION_TYPES).map(([id, t], i) => `
            <div class="type-opt" style="--c:${t.color}">
              <input type="radio" name="type" id="type-${id}" value="${id}" ${i === 0 ? 'checked' : ''}>
              <label for="type-${id}" title="${esc(t.hint)}">${ballIcon()}${esc(t.label)}</label>
            </div>`).join('')}
        </div>
      </fieldset>
      <fieldset>
        <legend>Options</legend>
        <div class="switches">
          <label data-ref="purified-opt" hidden><input type="checkbox" name="purified" aria-describedby="purified-hint"> Purifiés</label>
          <label><input type="checkbox" name="shiny"> ✦ Chromatique</label>
          <div class="switch-pair">
            <label><input type="checkbox" name="regional" aria-describedby="regional-hint"> Formes régionales</label>
            <label class="switch-only"><input type="checkbox" name="regionalOnly" aria-label="Formes régionales uniquement" aria-describedby="only-hint"> uniquement</label>
          </div>
          <div class="switch-pair">
            <label><input type="checkbox" name="variants" aria-describedby="variants-hint"> Autres formes</label>
            <label class="switch-only"><input type="checkbox" name="variantsOnly" aria-label="Autres formes uniquement" aria-describedby="only-hint"> uniquement</label>
          </div>
        </div>
        <p class="hint" id="purified-hint" data-ref="purified-hint" hidden>Purifiés : suit la version purifiée de tes Obscurs (un purifié est toujours un ancien Obscur).</p>
        <p class="hint" id="regional-hint">Formes régionales : Alola, Galar, Hisui et Paldea.</p>
        <p class="hint" id="variants-hint">Autres formes : une case pour chaque style de Plumeline, couleur de Flabébé, motif de Prismillon, et les fusions (Kyurem Noir, Necrozma Crinière du Couchant…). Modifiable plus tard.</p>
        <p class="hint" id="only-hint">« Uniquement » : la collection ne montre que ces formes. Les deux cochées ensemble, elles s'affichent côte à côte.</p>
      </fieldset>
      <div class="field">
        <label for="col-name">Nom</label>
        <input id="col-name" name="name" maxlength="80" autocomplete="off">
      </div>
      <p class="preview" data-ref="preview" aria-live="polite"></p>
      <div class="dialog-actions">
        <button type="submit" class="btn" value="cancel" formnovalidate>Annuler</button>
        <button type="submit" class="btn btn-primary" value="ok">Créer</button>
      </div>
    </form>`;

  const form = dlg.querySelector('form');
  const nameInput = form.elements.namedItem('name');

  const read = () => ({
    type: form.elements.namedItem('type').value,
    shiny: form.elements.namedItem('shiny').checked,
    regional: form.elements.namedItem('regional').checked,
    variants: form.elements.namedItem('variants').checked,
    purified: form.elements.namedItem('purified').checked,
    regionalOnly: form.elements.namedItem('regionalOnly').checked,
    variantsOnly: form.elements.namedItem('variantsOnly').checked,
  });

  // "Uniquement" coche la case de base ; décocher la base retire le "uniquement".
  const LINKS = [['regional', 'regionalOnly'], ['variants', 'variantsOnly']];
  form.addEventListener('change', (ev) => {
    for (const [base, only] of LINKS) {
      const b = form.elements.namedItem(base), o = form.elements.namedItem(only);
      if (ev.target === o && o.checked) b.checked = true;
      if (ev.target === b && !b.checked) o.checked = false;
    }
  });

  function refresh() {
    // L'option n'a pas de sens pour Méga ou Gigamax.
    const regionalBox = form.elements.namedItem('regional');
    const allowed = REGIONAL_OPTION_TYPES.has(form.elements.namedItem('type').value);
    regionalBox.disabled = !allowed;
    if (!allowed) regionalBox.checked = false;
    const regionalOnlyBox = form.elements.namedItem('regionalOnly');
    regionalOnlyBox.disabled = !allowed;
    if (!allowed) regionalOnlyBox.checked = false;
    const variantsBox = form.elements.namedItem('variants');
    const variantsAllowed = VARIANT_OPTION_TYPES.has(form.elements.namedItem('type').value);
    variantsBox.disabled = !variantsAllowed;
    if (!variantsAllowed) variantsBox.checked = false;
    const variantsOnlyBox = form.elements.namedItem('variantsOnly');
    variantsOnlyBox.disabled = !variantsAllowed;
    if (!variantsAllowed) variantsOnlyBox.checked = false;
    // "Purifiés" n'apparaît que pour le type Obscur.
    const purifiedAllowed = PURIFIED_OPTION_TYPES.has(form.elements.namedItem('type').value);
    dlg.querySelector('[data-ref="purified-opt"]').hidden = !purifiedAllowed;
    dlg.querySelector('[data-ref="purified-hint"]').hidden = !purifiedAllowed;
    if (!purifiedAllowed) form.elements.namedItem('purified').checked = false;
    const opts = read();
    nameInput.placeholder = defaultName(opts);
    const list = entriesFor({ ...opts });
    const n = list.filter((e) => e.released).length;
    const upcoming = list.length - n;
    dlg.querySelector('[data-ref="preview"]').textContent = n
      ? `Cette collection contiendra ${n} Pokémon${upcoming ? `, plus ${upcoming} pas encore sortis (affichés, non cochables)` : ''}.`
      : 'Aucun Pokémon ne correspond à cette combinaison pour l’instant.';
  }
  form.addEventListener('change', refresh);
  refresh();

  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      if (dlg.returnValue !== 'ok') return resolve(null);
      resolve(makeCollection({ ...read(), name: nameInput.value }));
    }, { once: true });
    dlg.returnValue = '';
    dlg.showModal();
  });
}

/** Demande une confirmation. Résout avec true si l'utilisateur confirme. */
export function confirmDialog({ title, message, confirmLabel = 'Confirmer', danger = false }) {
  const dlg = /** @type {HTMLDialogElement} */ (document.getElementById('confirm-dialog'));
  dlg.innerHTML = `
    <form method="dialog">
      <h2 id="confirm-title">${esc(title)}</h2>
      <p>${esc(message)}</p>
      <div class="dialog-actions">
        <button type="submit" class="btn" value="cancel" autofocus>Annuler</button>
        <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="ok">${esc(confirmLabel)}</button>
      </div>
    </form>`;
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
  });
}
