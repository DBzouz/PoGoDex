import { StorageError, byOrder } from './adapter.js';

export const DEFAULT_KEY = 'pogodex:v1';
export const SCHEMA_VERSION = 1;

const emptyDb = () => ({ version: SCHEMA_VERSION, collections: {}, caught: {} });

/**
 * Remet au goût du jour les collections créées par une version précédente.
 * Ancien type "exclusive" -> collection Normal avec l'option exclusivités (et une case par forme,
 * comme avant). Ancien type "regional" -> collection Normal avec l'option formes régionales
 * (le filtre "Formes régionales" de la collection permet de n'afficher qu'elles).
 * Ancien type "purified" -> collection Obscur avec l'option Purifiés.
 * Les coches gardent les mêmes clés, rien n'est perdu.
 */
export function upgrade(db) {
  for (const c of Object.values(db.collections ?? {})) {
    if (c.type === 'exclusive') Object.assign(c, { type: 'normal', exclusives: true, variants: true });
    if (c.type === 'regional') Object.assign(c, { type: 'normal', regional: true });
    if (c.type === 'purified') Object.assign(c, { type: 'shadow', purified: true });
  }
  return db;
}

/**
 * Implémentation localStorage du StorageAdapter.
 * Toute la base tient dans une seule clé JSON : simple, atomique à l'écriture,
 * et largement assez petit (quelques Ko par collection).
 * @param {{ key?: string }} [options]  clé localStorage ; les tests en utilisent une autre,
 *   pour ne jamais toucher aux vraies collections, même si une page de test est interrompue.
 * @returns {import('./adapter.js').StorageAdapter & { persistent: boolean }}
 */
export function createLocalAdapter({ key: KEY = DEFAULT_KEY } = {}) {
  let persistent = true;
  let memory = null; // repli si localStorage est indisponible

  try {
    const probe = `${KEY}:probe`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
  } catch {
    persistent = false; // navigation privée stricte, cookies bloqués...
    memory = emptyDb();
  }

  function read() {
    if (!persistent) return memory;
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyDb();
    try {
      const db = JSON.parse(raw);
      if (!db || typeof db !== 'object' || db.version !== SCHEMA_VERSION) throw new Error('schéma inattendu');
      return upgrade(db);
    } catch (err) {
      // On met de côté la donnée illisible au lieu de l'écraser silencieusement.
      localStorage.setItem(`${KEY}:corrupt:${Date.now()}`, raw);
      console.error('Base locale illisible, copie de sauvegarde créée.', err);
      return emptyDb();
    }
  }

  function write(db) {
    if (!persistent) {
      memory = db;
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch (err) {
      throw new StorageError("Impossible d'enregistrer : l'espace de stockage du navigateur est plein.", err);
    }
  }

  return {
    persistent,

    async listCollections() {
      return Object.values(read().collections).sort(byOrder);
    },

    async getCollection(id) {
      return read().collections[id] ?? null;
    },

    async saveCollection(c) {
      const db = read();
      const now = new Date().toISOString();
      const stored = db.collections[c.id];
      // La position n'est modifiée que par reorderCollections : un objet lu avant un
      // réordonnancement ne doit pas remettre l'ancienne place en l'enregistrant.
      const saved = { ...c, order: stored ? stored.order : c.order, createdAt: c.createdAt ?? now, updatedAt: now };
      // Une nouvelle collection se place en bas de la liste. Les anciennes collections
      // sans position en reçoivent une d'abord, sinon elles passeraient après la nouvelle.
      if (!stored && saved.order === undefined) {
        const existing = Object.values(db.collections).sort(byOrder);
        existing.forEach((x, i) => { x.order = i; });
        saved.order = existing.length;
      }
      db.collections[c.id] = saved;
      db.caught[c.id] ??= [];
      write(db);
      return saved;
    },

    async deleteCollection(id) {
      const db = read();
      delete db.collections[id];
      delete db.caught[id];
      write(db);
    },

    async reorderCollections(ids) {
      const db = read();
      const unknown = ids.filter((id) => !db.collections[id]);
      if (unknown.length) throw new StorageError('Une collection a été supprimée entre-temps. Recharge la page.');
      ids.forEach((id, i) => { db.collections[id].order = i; });
      write(db);
    },

    async getCaught(collectionId) {
      return new Set(read().caught[collectionId] ?? []);
    },

    async setCaught(collectionId, key, caught) {
      const db = read();
      if (!db.collections[collectionId]) throw new StorageError('Cette collection n’existe plus.');
      const set = new Set(db.caught[collectionId] ?? []);
      caught ? set.add(key) : set.delete(key);
      db.caught[collectionId] = [...set];
      db.collections[collectionId].updatedAt = new Date().toISOString();
      write(db);
    },

    async exportAll() {
      return { app: 'pogo-dex', exportedAt: new Date().toISOString(), ...read() };
    },

    async importAll(data) {
      if (!data || data.app !== 'pogo-dex' || data.version !== SCHEMA_VERSION
        || typeof data.collections !== 'object' || typeof data.caught !== 'object') {
        throw new StorageError("Ce fichier n'est pas une sauvegarde PoGo Dex valide.");
      }
      write({ version: SCHEMA_VERSION, collections: data.collections, caught: data.caught });
    },
  };
}
