// Vue d'une collection : grille cliquable, onglets Tout / Attrapé / Manque,
// recherche, filtre par région et filtre classiques / formes régionales.
import { collectionStyle, REGIONAL_OPTION_TYPES, VARIANT_OPTION_TYPES, EXCLUSIVE_OPTION_TYPES, entriesFor, progress } from '../domain/collections.js';
import { REGIONS, REGION_ORDER, spriteUrl } from '../data/pokedex.js';
import { esc, ballIcon, formatDex, normalize, toast, userMessage, FALLBACK_SPRITE } from './dom.js';
import { badgesHtml } from './home.js';

const TABS = [
  { id: 'all', label: 'Tout' },
  { id: 'have', label: 'Attrapé' },
  { id: 'need', label: 'Manque' },
];

/** Onglet et région choisis, mémorisés par collection sur cet appareil. */
const viewKey = (id) => `pogodex:view:${id}`;
function loadView(id, regions) {
  try {
    const saved = JSON.parse(localStorage.getItem(viewKey(id)) ?? '{}');
    return {
      tab: TABS.some((t) => t.id === saved.tab) ? saved.tab : 'all',
      region: regions.includes(saved.region) ? saved.region : null, // région disparue : on oublie
    };
  } catch {
    return { tab: 'all', region: null };
  }
}
function saveView(id, { tab, region }) {
  try { localStorage.setItem(viewKey(id), JSON.stringify({ tab, region })); } catch {}
}

/** Logo des formes qui n'apparaissent qu'en combat (épées croisées + texte lu par les lecteurs d'écran). */
const BATTLE_TAG = `<span class="battle-tag" title="Forme réservée au combat">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l10 10M4 4h4M4 4v4M20 4L10 14M20 4h-4M20 4v4M7 17l-3 3M17 17l3 3M8 14l2 2M16 14l-2 2"/></svg>
  Combat<span class="sr-only"> : forme réservée au combat</span></span>`;

const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/**
 * @param {HTMLElement} root
 * @param {{ store: import('../storage/adapter.js').StorageAdapter, id: string, onDelete: (col) => void }} ctx
 */
export async function renderCollection(root, ctx) {
  const { store, id, onDelete } = ctx;
  const col = await store.getCollection(id);
  if (!col) return false;

  const entries = entriesFor(col);
  const caught = await store.getCaught(col.id);
  const regions = [...new Set(entries.map((e) => e.zone))].sort((a, b) => REGION_ORDER.indexOf(a) - REGION_ORDER.indexOf(b));
  const searchIndex = new Map(entries.map((e) => [e.key, normalize(`${e.name} ${e.variant ?? ''} ${e.dex}`)]));
  const view = { ...loadView(col.id, regions), query: '', form: 'all', exclusiveOnly: false, hideUpcoming: false };
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const upcomingCount = entries.filter((e) => !e.released).length;
  const exclusiveCount = entries.filter((e) => e.exclusive).length;
  const exclusiveCollection = Boolean(col.exclusives) && EXCLUSIVE_OPTION_TYPES.has(col.type);
  const hasRegional = entries.some((e) => e.form === 'regional');
  const hasClassic = entries.some((e) => e.form !== 'regional');

  root.style.setProperty('--c', collectionStyle(col).color);
  root.innerHTML = `
    <a class="back" href="#/">← Mes collections</a>
    <section class="col-hero" aria-labelledby="col-title">
      ${ballIcon()}
      <div>
        <div class="title-row" data-ref="title-row">
          <h1 id="col-title">${esc(col.name)}</h1>
          <button type="button" class="icon-btn rename-btn" data-action="rename" aria-label="Renommer la collection" title="Renommer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>
          </button>
        </div>
        <form class="rename-form" data-ref="rename-form" hidden>
          <label class="sr-only" for="rename-input">Nouveau nom</label>
          <input id="rename-input" name="name" type="text" maxlength="80" autocomplete="off" enterkeyhint="done" required>
          <button type="submit" class="btn btn-primary">Enregistrer</button>
          <button type="button" class="btn btn-ghost" data-action="rename-cancel">Annuler</button>
        </form>
        ${badgesHtml(col)}
      </div>
      <div class="hero-actions">
        <button type="button" class="btn btn-ghost btn-danger" data-action="delete" aria-label="Supprimer la collection">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
          <span class="btn-label">Supprimer</span>
        </button>
      </div>
      <div class="progress-row">
        <progress max="1" value="0" aria-label="Progression"></progress>
        <span data-ref="progress-text"></span>
      </div>
      ${/* Option retirée de la création : l'interrupteur ne reste que pour éteindre une ancienne collection. */ ''}
      ${exclusiveCollection ? `
      <label class="hero-option">
        <input type="checkbox" role="switch" data-action="toggle-exclusives" ${exclusiveCollection ? 'checked' : ''}>
        <span>Exclusivités régionales uniquement <small>(Pokémon liés à une zone du monde)</small></span>
      </label>` : ''}
      ${REGIONAL_OPTION_TYPES.has(col.type) ? `
      <label class="hero-option">
        <input type="checkbox" role="switch" data-action="toggle-regional" ${col.regional ? 'checked' : ''}>
        <span>Inclure les formes régionales <small>(Alola, Galar, Hisui, Paldea)</small></span>
      </label>
      <label class="hero-option hero-suboption">
        <input type="checkbox" role="switch" data-action="toggle-regionalOnly" ${col.regionalOnly ? 'checked' : ''}>
        <span>Formes régionales uniquement</span>
      </label>` : ''}
      ${VARIANT_OPTION_TYPES.has(col.type) ? `
      <label class="hero-option">
        <input type="checkbox" role="switch" data-action="toggle-variants" ${col.variants ? 'checked' : ''}>
        <span>Autres formes <small>(Sancoki, Plumeline, Prismillon, fusions…)</small></span>
      </label>
      <label class="hero-option hero-suboption">
        <input type="checkbox" role="switch" data-action="toggle-variantsOnly" ${col.variantsOnly ? 'checked' : ''}>
        <span>Autres formes uniquement</span>
      </label>` : ''}
    </section>

    <div class="toolbar">
      <div class="search-row">
        <div class="search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <label class="sr-only" for="search-input">Rechercher un Pokémon par nom ou numéro</label>
          <input id="search-input" type="search" placeholder="Rechercher (nom ou n°)  /" autocomplete="off" enterkeyhint="search">
        </div>
        <!-- Sur mobile, régions et options sont repliées derrière ce bouton (voir .filters dans le CSS). -->
        <button type="button" class="btn filters-btn" data-action="toggle-filters"
          aria-expanded="false" aria-controls="filters-panel">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
          Filtres <span class="filter-badge" data-ref="filter-badge" hidden></span>
        </button>
      </div>
      <div class="segmented" role="group" aria-label="Afficher">
        ${TABS.map((t) => `<button type="button" data-tab="${t.id}" aria-pressed="${t.id === view.tab}">${t.label} <span data-count="${t.id}"></span></button>`).join('')}
      </div>
      <div class="filters" id="filters-panel">
      ${regions.length > 1 ? `
      <div class="chips" role="group" aria-label="Région">
        <button type="button" class="chip" data-region="" aria-pressed="${!view.region}">Toutes</button>
        ${regions.map((g) => `<button type="button" class="chip" data-region="${g}" aria-pressed="${g === view.region}">${REGIONS[g] ?? `Gén. ${g}`}</button>`).join('')}
      </div>` : ''}
      ${hasRegional && hasClassic ? `
      <div class="chips" role="group" aria-label="Forme">
        <button type="button" class="chip" data-form="all" aria-pressed="true">Toutes les formes</button>
        <button type="button" class="chip" data-form="classic" aria-pressed="false">Classiques</button>
        <button type="button" class="chip" data-form="regional" aria-pressed="false">Formes régionales</button>
      </div>` : ''}
      ${(exclusiveCount && !exclusiveCollection) || upcomingCount ? `
      <div class="chips" role="group" aria-label="Disponibilité">
        ${exclusiveCount && !exclusiveCollection ? `
        <button type="button" class="chip chip-exclusive" data-action="exclusive-only" aria-pressed="false">
          <span aria-hidden="true">🌍</span> Exclusivités régionales (${exclusiveCount})
        </button>` : ''}
        ${upcomingCount ? `
        <button type="button" class="chip" data-action="hide-upcoming" aria-pressed="false">
          Masquer les non sortis (${upcomingCount})
        </button>` : ''}
      </div>` : ''}
      </div>
    </div>

    <p class="result-count" data-ref="result-count" role="status"></p>
    <ul class="grid" data-ref="grid"></ul>`;

  const $ = (sel) => root.querySelector(sel);
  const grid = $('[data-ref="grid"]');
  const progressEl = $('progress');

  function visibleEntries() {
    const q = normalize(view.query);
    return entries.filter((e) => {
      if (view.region && e.zone !== view.region) return false;
      if (view.form === 'regional' && e.form !== 'regional') return false;
      if (view.form === 'classic' && e.form === 'regional') return false;
      if (view.exclusiveOnly && !e.exclusive) return false;
      if (view.hideUpcoming && !e.released) return false;
      if (view.tab === 'have' && !caught.has(e.key)) return false;
      // "Manque" : seulement ce qu'on peut réellement attraper.
      // Manque : tout ce qui n'est pas coché, y compris les Pokémon pas encore sortis (grisés).
      if (view.tab === 'need' && caught.has(e.key)) return false;
      return !q || searchIndex.get(e.key).includes(q);
    });
  }

  function cardHtml(e) {
    // Pas encore sorti : carte visible mais inerte (une <div>, pas un bouton), donc
    // ni cliquable, ni atteignable au clavier, et annoncée comme telle.
    if (!e.released) {
      return `<li><div class="poke is-upcoming">
        <img class="sprite" src="${spriteUrl(e)}" alt="" width="88" height="88" loading="lazy" decoding="async">
        <span class="name">${esc(e.name)}</span>
        ${e.variant ? `<span class="variant-tag">${esc(e.variant)}</span>` : ''}
        ${e.battle ? BATTLE_TAG : ''}
        <span class="num">${formatDex(e.dex)}</span>
        <span class="upcoming-tag">Pas encore sorti</span>
      </div></li>`;
    }
    const owned = caught.has(e.key);
    return `<li><button type="button" class="poke" data-key="${e.key}" aria-pressed="${owned}">
        ${col.shiny ? '<span class="spark" aria-hidden="true">✦</span>' : ''}
        <span class="check">${CHECK_SVG}</span>
        <img class="sprite" src="${spriteUrl(e, { shiny: col.shiny })}" alt="" width="88" height="88" loading="lazy" decoding="async">
        <span class="name">${esc(e.name)}</span>
        ${e.variant ? `<span class="variant-tag">${esc(e.variant)}</span>` : ''}
        ${e.battle ? BATTLE_TAG : ''}
        <span class="num">${formatDex(e.dex)}</span>
        ${e.region ? `<span class="region-tag">${esc(e.region)}</span>` : ''}
        ${e.exclusive && !(exclusiveCollection || view.exclusiveOnly) ? '<span class="exclusive-tag">🌍 Exclusif</span>' : ''}
        ${e.exclusive && (exclusiveCollection || view.exclusiveOnly) ? `<span class="zone" title="${esc(e.exclusive)}">${e.exclusiveByForm ? 'Selon la forme. ' : ''}${esc(e.exclusive)}</span>` : ''}
      </button></li>`;
  }

  function updateStats() {
    const p = progress(entries, caught);
    progressEl.max = p.total || 1;
    progressEl.value = p.owned;
    $('[data-ref="progress-text"]').innerHTML = `<strong>${p.owned}</strong> / ${p.total} capturés · ${p.percent} %`
      + (p.upcoming ? `<span class="upcoming-note"> · ${p.upcoming} pas encore sortis</span>` : '');
    $('[data-count="all"]').textContent = p.total + p.upcoming;
    $('[data-count="have"]').textContent = p.owned;
    $('[data-count="need"]').textContent = entries.filter((e) => !caught.has(e.key)).length;
  }

  /** Badge du bouton Filtres : combien de filtres sont actifs (utile quand le panneau est replié). */
  function updateFilterBadge() {
    const active = [view.region, view.form !== 'all', view.exclusiveOnly, view.hideUpcoming].filter(Boolean).length;
    const badge = $('[data-ref="filter-badge"]');
    badge.hidden = active === 0;
    badge.textContent = String(active);
    $('[data-action="toggle-filters"]').setAttribute('aria-label', active ? `Filtres, ${active} actif${active > 1 ? 's' : ''}` : 'Filtres');
  }

  function renderGrid() {
    updateFilterBadge();
    const list = visibleEntries();
    $('[data-ref="result-count"]').textContent = `${list.length} Pokémon affiché${list.length > 1 ? 's' : ''}`;
    if (list.length === 0) {
      const unfiltered = !view.query && !view.region && view.form === 'all' && !view.exclusiveOnly;
      let message = '<strong>Aucun résultat</strong>Essaie un autre nom, numéro ou filtre.';
      if (view.tab === 'need' && unfiltered) message = '<strong>Collection complète !</strong>Il ne te manque plus aucun Pokémon ici.';
      else if (view.tab === 'need') message = '<strong>Rien ne manque ici !</strong>Tout est attrapé pour ce filtre.';
      else if (view.tab === 'have') message = '<strong>Aucun Pokémon attrapé ici</strong>Touche une carte dans « Tout » ou « Manque » pour la cocher.';
      grid.innerHTML = `<li class="empty">${message}</li>`;
      return;
    }
    grid.innerHTML = list.map(cardHtml).join('');
  }

  /**
   * Coche ou décoche, de façon optimiste : l'interface réagit tout de suite et revient
   * en arrière si l'écriture échoue (hors ligne, session expirée…).
   * @returns {Promise<boolean>} true si c'est enregistré
   */
  async function setOwned(key, value) {
    value ? caught.add(key) : caught.delete(key);
    grid.querySelector(`[data-key="${key}"]`)?.setAttribute('aria-pressed', String(value));
    updateStats();
    try {
      await store.setCaught(col.id, key, value);
      return true;
    } catch (err) {
      value ? caught.delete(key) : caught.add(key);
      updateStats();
      renderGrid();
      toast(userMessage(err), { error: true });
      return false;
    }
  }

  /** Retire une carte de la grille en douceur (fondu), puis met à jour le compte affiché. */
  function removeCard(btn) {
    const li = btn.closest('li');
    // Clavier : le focus passe à la carte suivante (ou précédente) au lieu de se perdre.
    const neighbour = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('button.poke');
    if (li.contains(document.activeElement)) neighbour?.focus({ preventScroll: true });
    li.classList.add('is-leaving');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      li.remove();
      const left = grid.querySelectorAll(':scope > li:not(.empty)').length;
      if (left === 0) renderGrid(); // message « Collection complète ! » ou « Aucun résultat »
      else $('[data-ref="result-count"]').textContent = `${left} Pokémon affiché${left > 1 ? 's' : ''}`;
    }, reduced ? 0 : 260);
  }

  // Un seul écouteur pour toute la grille (délégation) : rapide même avec 1000 cartes.
  grid.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button.poke');
    if (!btn || btn.closest('.is-leaving')) return;
    const key = btn.dataset.key;
    const next = !caught.has(key);
    // Dans « Manque », un Pokémon attrapé n'a plus sa place (et inversement dans « Attrapé ») :
    // sa carte s'efface, avec un « Annuler » pour rattraper un tap raté.
    const leaves = (view.tab === 'need' && next) || (view.tab === 'have' && !next);
    if (leaves) removeCard(btn);
    if (!(await setOwned(key, next)) || !leaves) return;
    const name = byKey.get(key)?.name ?? 'Pokémon';
    toast(`${name} ${next ? 'attrapé' : 'retiré des attrapés'}`, {
      action: {
        label: 'Annuler',
        onClick: async () => {
          if (!(await setOwned(key, !next))) return;
          renderGrid();
          grid.querySelector(`[data-key="${key}"]`)?.focus();
        },
      },
    });
  });

  // L'événement "error" ne remonte pas : on l'écoute en phase de capture.
  grid.addEventListener('error', (ev) => {
    const img = ev.target;
    if (img.tagName === 'IMG' && img.src !== FALLBACK_SPRITE) img.src = FALLBACK_SPRITE;
  }, true);

  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    view.tab = b.dataset.tab;
    saveView(col.id, view);
    root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderGrid();
  }));

  root.querySelectorAll('[data-form]').forEach((b) => b.addEventListener('click', () => {
    view.form = b.dataset.form;
    root.querySelectorAll('[data-form]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderGrid();
  }));

  $('[data-action="hide-upcoming"]')?.addEventListener('click', (ev) => {
    view.hideUpcoming = !view.hideUpcoming;
    ev.currentTarget.setAttribute('aria-pressed', String(view.hideUpcoming));
    renderGrid();
  });

  $('[data-action="exclusive-only"]')?.addEventListener('click', (ev) => {
    const btn = ev.currentTarget;
    view.exclusiveOnly = !view.exclusiveOnly;
    btn.setAttribute('aria-pressed', String(view.exclusiveOnly));
    renderGrid();
  });

  // Options de la collection : les coches déjà posées sont conservées dans le stockage,
  // elles réapparaissent si on réactive l'option.
  const OPTIONS = {
    regional: ['Formes régionales ajoutées à la collection.', 'Formes régionales retirées (tes coches sont gardées).'],
    variants: ['Chaque forme a maintenant sa propre case.', 'Une seule case par espèce (tes coches par forme sont gardées).'],
    exclusives: ['Collection limitée aux exclusivités régionales.', 'Tous les Pokémon sont de retour (tes coches sont gardées).'],
    regionalOnly: ['Seules les formes régionales sont affichées.', 'Tous les Pokémon sont de retour (tes coches sont gardées).'],
    variantsOnly: ['Seules les autres formes sont affichées.', 'Tous les Pokémon sont de retour (tes coches sont gardées).'],
  };
  // "Uniquement" active la case de base ; couper la base coupe aussi le "uniquement".
  const linked = (field, on) => ({
    regional: on ? {} : { regionalOnly: false },
    variants: on ? {} : { variantsOnly: false },
    regionalOnly: on ? { regional: true } : {},
    variantsOnly: on ? { variants: true } : {},
  }[field] ?? {});
  // Renommer : le crayon remplace le titre par un champ ; Entrée enregistre, Échap annule.
  const titleRow = $('[data-ref="title-row"]');
  const renameForm = $('[data-ref="rename-form"]');
  const renameInput = renameForm.elements.name;
  const closeRename = () => {
    renameForm.hidden = true;
    titleRow.hidden = false;
    $('[data-action="rename"]').focus();
  };
  $('[data-action="rename"]').addEventListener('click', () => {
    renameInput.value = col.name;
    titleRow.hidden = true;
    renameForm.hidden = false;
    renameInput.focus();
    renameInput.select();
  });
  $('[data-action="rename-cancel"]').addEventListener('click', closeRename);
  renameInput.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); closeRename(); } });
  renameForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = renameInput.value.trim().slice(0, 80);
    if (!name) { toast('Le nom ne peut pas être vide.', { error: true }); renameInput.focus(); return; }
    if (name === col.name) { closeRename(); return; }
    renameForm.querySelectorAll('button, input').forEach((el) => { el.disabled = true; });
    try {
      await store.saveCollection({ ...col, name });
      col.name = name;
      $('#col-title').textContent = name;
      document.title = `${name} · PoGo Dex`;
      closeRename();
      toast(`Collection renommée en « ${name} »`);
    } catch (err) {
      toast(userMessage(err), { error: true });
    } finally {
      renameForm.querySelectorAll('button, input').forEach((el) => { el.disabled = false; });
    }
  });

  for (const [field, [onMsg, offMsg]] of Object.entries(OPTIONS)) {
    $(`[data-action="toggle-${field}"]`)?.addEventListener('change', async (ev) => {
      const box = ev.target;
      box.disabled = true;
      try {
        await store.saveCollection({ ...col, [field]: box.checked, ...linked(field, box.checked) });
        toast(box.checked ? onMsg : offMsg);
        await renderCollection(root, ctx);
        root.querySelector(`[data-action="toggle-${field}"]`)?.focus();
      } catch (err) {
        box.checked = !box.checked;
        box.disabled = false;
        toast(userMessage(err), { error: true });
      }
    });
  }

  root.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => {
    view.region = b.dataset.region ? Number(b.dataset.region) : null;
    saveView(col.id, view);
    root.querySelectorAll('[data-region]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderGrid();
  }));

  // Bouton Filtres (mobile) : ouvre ou replie le panneau ; Échap le replie et rend la main au bouton.
  const toolbar = $('.toolbar');
  const filtersBtn = $('[data-action="toggle-filters"]');
  const setFiltersOpen = (open) => {
    toolbar.classList.toggle('is-open', open);
    filtersBtn.setAttribute('aria-expanded', String(open));
  };
  if (!$('#filters-panel').children.length) filtersBtn.hidden = true;
  filtersBtn.addEventListener('click', () => setFiltersOpen(!toolbar.classList.contains('is-open')));
  $('#filters-panel').addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    setFiltersOpen(false);
    filtersBtn.focus();
  });

  let debounce;
  $('#search-input').addEventListener('input', (ev) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { view.query = ev.target.value; renderGrid(); }, 120);
  });

  $('[data-action="delete"]').addEventListener('click', () => onDelete(col));

  updateStats();
  renderGrid();
  return true;
}
