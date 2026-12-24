// Règles métier : quels Pokémon appartiennent à quelle collection, et où en est-on.
import { ENTRIES } from '../data/pokedex.js';
import { newId } from '../storage/adapter.js';

/** Métadonnées d'affichage de chaque type de collection. */
export const COLLECTION_TYPES = {
  normal:   { label: 'Normal',   color: '#e3443b', hint: 'Tous les Pokémon sortis' },
  shadow:   { label: 'Obscur',   color: '#7b4bc4', hint: 'Capturés à la Team GO Rocket' },
  lucky:    { label: 'Chanceux', color: '#d9a21b', hint: 'Obtenus par échange' },
  mega:     { label: 'Méga',     color: '#d1508a', hint: 'Méga-évolutions' },
  dynamax:  { label: 'Dynamax',  color: '#c2187a', hint: 'Combats Max' },
  gigamax:  { label: 'Gigamax',  color: '#e0245e', hint: 'Formes Gigamax' },
  costume:  { label: 'Costume',  color: '#2f9e8f', hint: 'Pokémon costumés des événements' },
};

/** Espèce "classique", variante de forme ou forme régionale : toutes se capturent, s'échangent, etc. */
const isSpecies = (e) => e.form === 'base' || e.form === 'variant' || e.form === 'regional';

/** Règle de base de chaque type (sans tenir compte de l'option Chromatique). */
const BASE_RULES = {
  normal:   (e) => isSpecies(e),
  shadow:   (e) => isSpecies(e) && e.shadow,
  lucky:    (e) => isSpecies(e) && !e.mythical,
  mega:     (e) => e.form === 'mega',
  dynamax:  (e) => isSpecies(e) && e.dynamax,
  gigamax:  (e) => e.form === 'gmax',
  costume:  (e) => e.form === 'costume',
};

/** Types de collection pour lesquels l'option "formes régionales" a un sens. */
export const REGIONAL_OPTION_TYPES = new Set(['normal', 'shadow', 'lucky', 'dynamax']);

/**
 * Option "Purifiés" : un Pokémon purifié est forcément un ancien Obscur, donc l'option
 * n'existe que pour le type Obscur. Mêmes Pokémon, autre version suivie.
 */
export const PURIFIED_OPTION_TYPES = new Set(['shadow']);
const PURIFIED_STYLE = { label: 'Purifié', color: '#5aa7d6', hint: 'Obscurs purifiés' };

/** Libellé et couleur d'une collection (une collection Obscur + Purifiés s'affiche "Purifié"). */
export function collectionStyle(c) {
  if (c.purified && PURIFIED_OPTION_TYPES.has(c.type)) return PURIFIED_STYLE;
  return COLLECTION_TYPES[c.type];
}

/** Types pour lesquels l'option "exclusivités régionales uniquement" a un sens (pas Méga ni Gigamax). */
export const EXCLUSIVE_OPTION_TYPES = REGIONAL_OPTION_TYPES;

/** La collection se limite-t-elle aux exclusivités régionales ? */
const onlyExclusives = (c) => Boolean(c.exclusives) && EXCLUSIVE_OPTION_TYPES.has(c.type);

/**
 * Types pour lesquels l'option "variantes de forme" a un sens. Obscur : seules les formes sorties
 * en obscur (data/shadow.json) ont une case. Dynamax : pas de source par forme, sauf Salarsen.
 */
export const VARIANT_OPTION_TYPES = new Set(['normal', 'lucky', 'shadow']);

/** Options "uniquement" : la collection ne montre que les formes régionales et/ou les autres formes. */
const onlyRegional = (c) => Boolean(c.regionalOnly) && REGIONAL_OPTION_TYPES.has(c.type);
const onlyVariants = (c) => Boolean(c.variantsOnly) && VARIANT_OPTION_TYPES.has(c.type);

/** La collection affiche-t-elle les formes une par une (Sancoki Mer Orient, Mer Occident…) ? */
export const showsVariants = (c) => (Boolean(c.variants) || onlyVariants(c)) && VARIANT_OPTION_TYPES.has(c.type);

/**
 * Sorti dans cette collection ? Un Pokémon sorti seulement en Dynamax (Wushours, Shifours)
 * reste « pas encore sorti » dans les autres collections.
 */
const releasedIn = (entry, collection) =>
  entry.released !== false && !(entry.dynamaxOnly && collection.type !== 'dynamax');

/**
 * Un Pokémon a-t-il sa place dans cette collection ?
 * @param {import('../data/pokedex.js').Entry} entry
 * @param {import('../storage/adapter.js').Collection} collection
 */
export function isEligible(entry, collection) {
  const baseRule = BASE_RULES[collection.type];
  if (!baseRule || !baseRule(entry)) return false;

  // Option "exclusivités régionales" : seulement les Pokémon (ou formes) liés à une zone du monde.
  if (onlyExclusives(collection) && !entry.exclusive) return false;

  // Formes régionales : seulement si la collection les inclut. Exception : une forme qui est
  // elle-même une exclusivité (Tauros de Paldea) dans une collection limitée aux exclusivités.
  const regionalWanted = collection.regional || onlyExclusives(collection) || onlyRegional(collection);
  if (entry.form === 'regional' && !regionalWanted) return false;

  // Variantes : soit l'espèce compte pour une case, soit chacune de ses formes (jamais les deux).
  // Exception Dynamax : quand les formes Dynamax sont connues une par une (Salarsen Aigüe et Grave),
  // chacune a sa case et l'espèce n'en a pas.
  const dynamaxForm = collection.type === 'dynamax' && entry.form === 'variant' && entry.dynamax;
  if (entry.form === 'variant' && !showsVariants(collection) && !dynamaxForm) return false;
  if (entry.hasVariants && showsVariants(collection)) return false;
  if (collection.type === 'dynamax' && entry.dynamaxByForm) return false;

  // Options "uniquement" : cochées ensemble, elles montrent les deux familles côte à côte.
  // Combinées aux exclusivités, elles restreignent encore (formes régionales exclusives…).
  const onlyForms = [onlyRegional(collection) && 'regional', onlyVariants(collection) && 'variant'].filter(Boolean);
  if (onlyForms.length && !onlyForms.includes(entry.form)) return false;

  // Option Chromatique : on retire les Pokémon sortis dont la version chromatique n'existe pas
  // encore dans le jeu (Zygarde, Marshadow…). Un Pokémon pas encore sorti reste affiché, grisé
  // et hors pourcentage, comme dans les autres collections : il pourra arriver chromatique.
  // Limite : GO Hub ne dit pas quels Obscurs ou Dynamax existent en chromatique, on suit donc
  // la disponibilité chromatique générale de l'espèce (ou de la forme, Méga, Gigamax, costume).
  if (collection.shiny && entry.shiny === false && releasedIn(entry, collection)) return false;
  return true;
}

/** Entrées d'une collection, dans l'ordre du Pokédex. */
export function entriesFor(collection) {
  // Sorti seulement en Dynamax (Wushours, Shifours) : ailleurs il reste visible mais « pas encore
  // sorti ». Même clé, donc une coche éventuelle est conservée le jour où il sort en normal.
  return ENTRIES.filter((e) => isEligible(e, collection))
    .map((e) => (e.released && !releasedIn(e, collection) ? Object.freeze({ ...e, released: false }) : e));
}

/**
 * Progression sur les seuls Pokémon sortis : un Pokémon pas encore dans le jeu
 * ne peut pas être capturé, il ne doit donc pas faire baisser le pourcentage.
 * @returns {{ owned: number, total: number, percent: number, upcoming: number }}
 */
export function progress(entries, caught) {
  let owned = 0, total = 0;
  for (const e of entries) {
    if (e.released === false) continue; // absent = sorti (formes, anciennes données)
    total += 1;
    if (caught.has(e.key)) owned += 1;
  }
  return { owned, total, percent: total ? Math.round((owned / total) * 100) : 0, upcoming: entries.length - total };
}

/** Nom proposé par défaut, ex. "Obscur chromatique + régionales". */
export function defaultName({ type, shiny, regional, variants, exclusives, purified, regionalOnly, variantsOnly }) {
  const label = collectionStyle({ type, purified })?.label ?? type;
  const opts = { type, regionalOnly, variantsOnly };
  const only = [onlyRegional(opts) && 'Formes régionales', onlyVariants(opts) && 'Autres formes'].filter(Boolean);
  let head = label;
  if (only.length) head = `${only.join(' et ').replace(' et Autres', ' et autres')}${type === 'normal' ? '' : ` (${label})`}`;
  else if (exclusives && EXCLUSIVE_OPTION_TYPES.has(type)) head = `Exclusivités régionales${type === 'normal' ? '' : ` (${label})`}`;
  const parts = [head];
  if (only.length && exclusives && EXCLUSIVE_OPTION_TYPES.has(type)) parts.push('exclusives');
  if (shiny) parts.push('chromatique');
  if (regional && !onlyRegional(opts) && REGIONAL_OPTION_TYPES.has(type)) parts.push('+ régionales');
  if (variants && !onlyVariants(opts) && VARIANT_OPTION_TYPES.has(type)) parts.push('+ variantes');
  return parts.join(' ');
}

/** @returns {import('../storage/adapter.js').Collection} */
export function makeCollection({ name, type, shiny = false, regional = false, variants = false, exclusives = false, purified = false,
  regionalOnly = false, variantsOnly = false }) {
  if (!COLLECTION_TYPES[type]) throw new Error(`Type de collection inconnu : ${type}`);
  // "Uniquement" implique la case de base : décocher la base retire aussi le "uniquement".
  const rOnly = Boolean(regionalOnly) && REGIONAL_OPTION_TYPES.has(type);
  const vOnly = Boolean(variantsOnly) && VARIANT_OPTION_TYPES.has(type);
  const opts = { type, shiny: Boolean(shiny), regional: (Boolean(regional) || rOnly) && REGIONAL_OPTION_TYPES.has(type),
    variants: (Boolean(variants) || vOnly) && VARIANT_OPTION_TYPES.has(type),
    regionalOnly: rOnly, variantsOnly: vOnly,
    exclusives: Boolean(exclusives) && EXCLUSIVE_OPTION_TYPES.has(type),
    purified: Boolean(purified) && PURIFIED_OPTION_TYPES.has(type) };
  const clean = (name ?? '').trim().slice(0, 80) || defaultName(opts);
  return { id: newId(), name: clean, ...opts };
}

/**
 * Données d'exemple au tout premier lancement.
 * @param {import('../storage/adapter.js').StorageAdapter} store
 */
export async function seedIfEmpty(store) {
  if ((await store.listCollections()).length > 0) return false;

  const samples = [
    { def: { name: 'Pokédex', type: 'normal' }, caught: (e) => e.dex % 7 !== 0 && e.dex < 140 },
    { def: { name: 'Shiny', type: 'normal', shiny: true }, caught: (e) => [1, 4, 7, 25, 129, 130, 133, 147].includes(e.dex) },
    { def: { name: 'Méga', type: 'mega' }, caught: (e) => [3, 6, 130].includes(e.dex) },
  ];
  for (const s of samples) {
    const col = await store.saveCollection(makeCollection(s.def));
    for (const e of entriesFor(col)) {
      if (s.caught(e)) await store.setCaught(col.id, e.key, true);
    }
  }
  return true;
}
