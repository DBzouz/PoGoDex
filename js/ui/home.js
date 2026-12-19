// Écran d'accueil : la liste des collections avec leur progression.
import { collectionStyle, entriesFor, progress } from '../domain/collections.js';
import { esc, ballIcon, toast, userMessage } from './dom.js';
import { makeSortable } from './sortable.js';

export function badgesHtml(col) {
  const type = collectionStyle(col);
  return `<span class="badges">
      <span class="badge">${esc(type.label)}</span>
      ${col.shiny ? '<span class="badge badge-shiny">✦ Chromatique</span>' : ''}
      ${col.exclusives ? '<span class="badge badge-exclusive">🌍 Exclusivités</span>' : ''}
      ${col.regionalOnly ? '<span class="badge badge-regional">Régionales uniquement</span>'
        : col.regional ? '<span class="badge badge-regional">+ Régionales</span>' : ''}
      ${col.variantsOnly ? '<span class="badge badge-variants">Autres formes uniquement</span>'
        : col.variants ? '<span class="badge badge-variants">+ Variantes</span>' : ''}
    </span>`;
}

/**
 * @param {HTMLElement} root
 * @param {{ store: import('../storage/adapter.js').StorageAdapter, onCreate: () => void }} ctx
 */
export async function renderHome(root, ctx) {
  const { store, onCreate } = ctx;
  const collections = await store.listCollections();
  const cards = await Promise.all(collections.map(async (col) => {
    const p = progress(entriesFor(col), await store.getCaught(col.id));
    const color = collectionStyle(col)?.color;
    return `
      <li data-id="${esc(col.id)}" data-name="${esc(col.name)}">
        <a class="col-card" href="#/c/${encodeURIComponent(col.id)}" style="--c:${color}">
          <span class="col-card-head">
            ${ballIcon()}
            <span>
              <h2>${esc(col.name)}</h2>
              ${badgesHtml(col)}
            </span>
          </span>
          <span class="progress-row">
            <progress max="${p.total}" value="${p.owned}" aria-label="Progression de ${esc(col.name)}"></progress>
            <span><strong>${p.owned}</strong> / ${p.total} · ${p.percent} %</span>
          </span>
        </a>
        ${collections.length > 1 ? `<button type="button" class="drag-handle" data-drag-handle
          aria-label="Déplacer « ${esc(col.name)} »" aria-describedby="sort-help">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
        </button>` : ''}
      </li>`;
  }));

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Mes collections</h1>
        <p>${collections.length ? `${collections.length} collection${collections.length > 1 ? 's' : ''}` : 'Crée ta première collection pour commencer.'}</p>
        ${collections.length > 1 ? `<p class="sort-hint" id="sort-help">Fais glisser la poignée <span aria-hidden="true">⠿</span> pour réorganiser (ou utilise les flèches du clavier dessus).</p>` : ''}
      </div>
      <button type="button" class="btn btn-primary" data-action="create">+ Nouvelle collection</button>
    </div>
    <p class="sr-only" aria-live="assertive" data-ref="sort-status"></p>
    <ul class="collections" data-ref="collections">
      ${cards.join('')}
      <li>
        <button type="button" class="col-card col-card-new" data-action="create">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          Nouvelle collection
        </button>
      </li>
    </ul>`;

  root.querySelectorAll('[data-action="create"]').forEach((b) => b.addEventListener('click', onCreate));

  if (collections.length > 1) {
    const status = root.querySelector('[data-ref="sort-status"]');
    makeSortable(root.querySelector('[data-ref="collections"]'), {
      nameOf: (li) => li.dataset.name,
      announce: (msg) => { status.textContent = msg; },
      onReorder: async (ids) => {
        try {
          await store.reorderCollections(ids);
        } catch (err) {
          toast(userMessage(err), { error: true });
          await renderHome(root, ctx); // on revient à l'ordre réellement enregistré
        }
      },
    });
  }
}
