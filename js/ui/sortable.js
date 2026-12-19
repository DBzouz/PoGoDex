// Liste réordonnable, sans dépendance.
//
// - Souris, doigt et stylet : Pointer Events sur une poignée [data-drag-handle].
//   (L'API HTML5 "drag and drop" ne marche pas au doigt sur mobile, d'où ce choix.)
// - Clavier : flèches / Début / Fin sur la poignée, avec annonce pour lecteur d'écran.
// - Échap pendant un glisser : annule et remet l'ordre de départ.

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EDGE = 80;        // px : zone près du bord de l'écran qui déclenche le défilement auto
const SCROLL_STEP = 14; // px par image

/**
 * @param {HTMLElement} list  conteneur dont les enfants <li data-id> sont réordonnables
 * @param {{
 *   onReorder: (ids: string[]) => void,
 *   announce: (message: string) => void,
 *   nameOf: (li: HTMLElement) => string,
 * }} opts
 */
export function makeSortable(list, { onReorder, announce, nameOf }) {
  const items = () => [...list.querySelectorAll(':scope > li[data-id]')];
  const ids = () => items().map((li) => li.dataset.id);
  const position = (li) => `${items().indexOf(li) + 1} sur ${items().length}`;

  /** Anime les autres cartes vers leur nouvelle place (technique FLIP). */
  function withFlip(moving, mutate) {
    const others = items().filter((li) => li !== moving);
    const before = new Map(others.map((li) => [li, li.getBoundingClientRect()]));
    mutate();
    if (reduceMotion()) return;
    for (const li of others) {
      const a = before.get(li);
      const b = li.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (dx || dy) li.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    }
  }

  // ---------- Glisser-déposer au pointeur ----------
  let drag = null;

  function onPointerDown(ev) {
    const handle = ev.target.closest('[data-drag-handle]');
    if (!handle || ev.button !== 0 || drag) return;
    const li = handle.closest('li[data-id]');
    ev.preventDefault();
    const rect = li.getBoundingClientRect();
    drag = {
      li, handle, pointerId: ev.pointerId,
      grabX: ev.clientX - rect.left, grabY: ev.clientY - rect.top,
      x: ev.clientX, y: ev.clientY, tx: 0, ty: 0,
      startIds: ids(), lastTarget: null, raf: 0,
    };
    li.classList.add('is-dragging');
    list.classList.add('is-sorting');
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onDragKey);
    drag.raf = requestAnimationFrame(tick);
  }

  /** Fait suivre le pointeur à la carte, quelle que soit sa place actuelle dans la grille. */
  function follow() {
    const { li } = drag;
    const r = li.getBoundingClientRect();
    const naturalLeft = r.left - drag.tx;
    const naturalTop = r.top - drag.ty;
    drag.tx = drag.x - drag.grabX - naturalLeft;
    drag.ty = drag.y - drag.grabY - naturalTop;
    li.style.translate = `${drag.tx}px ${drag.ty}px`;
  }

  function hitTest() {
    const el = document.elementFromPoint(drag.x, drag.y);
    const target = el?.closest('li[data-id]');
    if (!target || target === drag.li || target.parentElement !== list) {
      drag.lastTarget = null;
      return;
    }
    if (target === drag.lastTarget) return; // évite l'effet "ping-pong" juste après un échange
    drag.lastTarget = target;
    const all = items();
    const after = all.indexOf(target) > all.indexOf(drag.li);
    withFlip(drag.li, () => (after ? target.after(drag.li) : target.before(drag.li)));
  }

  function onPointerMove(ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    hitTest();
    follow();
  }

  /** Défilement automatique quand on approche du haut ou du bas de l'écran. */
  function tick() {
    if (!drag) return;
    const dy = drag.y < EDGE ? -SCROLL_STEP : drag.y > innerHeight - EDGE ? SCROLL_STEP : 0;
    if (dy) {
      scrollBy(0, dy);
      hitTest();
      follow();
    }
    drag.raf = requestAnimationFrame(tick);
  }

  function endDrag({ cancel = false } = {}) {
    const { li, handle, startIds } = drag;
    cancelAnimationFrame(drag.raf);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onDragKey);
    drag = null;

    if (cancel) {
      withFlip(li, () => startIds.forEach((id) => list.append(list.querySelector(`:scope > li[data-id="${CSS.escape(id)}"]`))));
      list.append(...[...list.children].filter((c) => !c.dataset.id)); // la carte "Nouvelle collection" reste en dernier
    }
    // Retour en douceur de la carte vers sa place.
    if (!reduceMotion() && li.style.translate) {
      li.animate([{ translate: li.style.translate }, { translate: '0 0' }], { duration: 160, easing: 'ease-out' });
    }
    li.style.translate = '';
    li.classList.remove('is-dragging');
    list.classList.remove('is-sorting');

    const changed = ids().join() !== startIds.join();
    if (cancel) announce('Déplacement annulé.');
    else if (changed) {
      announce(`« ${nameOf(li)} » déplacée en position ${position(li)}.`);
      onReorder(ids());
    }
    handle.focus({ preventScroll: true });
  }

  function onPointerUp(ev) {
    if (drag && ev.pointerId === drag.pointerId) endDrag({ cancel: ev.type === 'pointercancel' });
  }

  function onDragKey(ev) {
    if (drag && ev.key === 'Escape') {
      ev.preventDefault();
      endDrag({ cancel: true });
    }
  }

  // ---------- Clavier ----------
  function onKeyDown(ev) {
    const handle = ev.target.closest('[data-drag-handle]');
    if (!handle || drag) return;
    const li = handle.closest('li[data-id]');
    const all = items();
    const i = all.indexOf(li);
    const dest = {
      ArrowUp: i - 1, ArrowLeft: i - 1, ArrowDown: i + 1, ArrowRight: i + 1, Home: 0, End: all.length - 1,
    }[ev.key];
    if (dest === undefined) return;
    ev.preventDefault();
    if (dest < 0 || dest >= all.length || dest === i) return;
    withFlip(li, () => (dest > i ? all[dest].after(li) : all[dest].before(li)));
    handle.focus({ preventScroll: true }); // déplacer un élément dans le DOM lui fait perdre le focus
    handle.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
    announce(`« ${nameOf(li)} » en position ${position(li)}.`);
    onReorder(ids());
  }

  list.addEventListener('pointerdown', onPointerDown);
  list.addEventListener('keydown', onKeyDown);
}
