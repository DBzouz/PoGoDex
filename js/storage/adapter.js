// Contrat commun à tous les backends de stockage.
// Toute méthode est asynchrone : localStorage répond tout de suite, Supabase
// répondra via le réseau, et l'interface n'a pas à savoir lequel est branché.

/**
 * @typedef {'normal'|'shadow'|'lucky'|'mega'|'dynamax'|'gigamax'|'costume'} CollectionType
 *
 * @typedef {Object} Collection
 * @property {string} id
 * @property {string} name
 * @property {CollectionType} type
 * @property {boolean} shiny
 * @property {boolean} [hundo]  ancienne option Hundo, retirée de l'interface (gardée si présente)
 * @property {boolean} [purified]  collection Obscur qui suit la version purifiée
 * @property {boolean} [exclusives]  seulement les exclusivités régionales
 * @property {boolean} [variants]  une case par forme (styles, couleurs, motifs…) au lieu d'une par espèce
 * @property {boolean} [regional]  inclut les formes régionales (absent = non, pour les anciennes collections)
 * @property {boolean} [regionalOnly]  seulement les formes régionales (implique regional)
 * @property {boolean} [variantsOnly]  seulement les autres formes (implique variants)
 * @property {number} [order]       position sur l'accueil (0 = en haut ; absent = après les autres)
 * @property {string} createdAt  ISO 8601
 * @property {string} updatedAt  ISO 8601
 *
 * @typedef {Object} StorageAdapter
 * @property {() => Promise<Collection[]>} listCollections
 * @property {(id: string) => Promise<Collection|null>} getCollection
 * @property {(c: Collection) => Promise<Collection>} saveCollection   crée ou met à jour
 * @property {(id: string) => Promise<void>} deleteCollection
 * @property {(ids: string[]) => Promise<void>} reorderCollections  enregistre l'ordre d'affichage
 * @property {(collectionId: string) => Promise<Set<string>>} getCaught  clés d'entrées possédées
 * @property {(collectionId: string, key: string, caught: boolean) => Promise<void>} setCaught
 * @property {() => Promise<object>} exportAll                         sauvegarde JSON
 * @property {(data: object) => Promise<void>} importAll
 */

/** Erreur de stockage avec un message lisible par l'utilisateur. */
export class StorageError extends Error {
  /** @param {string} userMessage @param {unknown} [cause] */
  constructor(userMessage, cause) {
    super(userMessage, { cause });
    this.name = 'StorageError';
  }
}

/** Tri d'affichage : position choisie par l'utilisateur, puis date de création. */
export function byOrder(a, b) {
  return (a.order ?? Infinity) - (b.order ?? Infinity) || a.createdAt.localeCompare(b.createdAt);
}

export function newId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
