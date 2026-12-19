// Adaptateur Supabase : mêmes méthodes que le stockage local, via l'API REST (PostgREST).
// Aucun SDK : de simples fetch. Prérequis : supabase/schema.sql exécuté dans le projet.
// La sécurité vient des règles RLS du schéma : chaque requête porte le jeton de
// l'utilisateur connecté, et la base ne renvoie que ses propres lignes.
import { StorageError, byOrder, newId } from './adapter.js';
import { SCHEMA_VERSION, upgrade } from './local.js';

/** Taille d'une page de lecture. Supabase plafonne à 1000 lignes par réponse. */
export const PAGE = 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Erreur d'authentification : l'app doit afficher l'écran de connexion. */
export class AuthRequiredError extends StorageError {
  constructor(message = 'Ta session a expiré. Reconnecte-toi.', cause) {
    super(message, cause);
    this.name = 'StorageError';
    this.authRequired = true;
  }
}

const toRow = (c) => ({
  id: c.id, name: c.name, type: c.type,
  shiny: Boolean(c.shiny), hundo: Boolean(c.hundo), regional: Boolean(c.regional),
  purified: Boolean(c.purified), exclusives: Boolean(c.exclusives), variants: Boolean(c.variants),
  regional_only: Boolean(c.regionalOnly), variants_only: Boolean(c.variantsOnly),
});

const toCollection = (r) => ({
  id: r.id, name: r.name, type: r.type, shiny: r.shiny, hundo: r.hundo,
  regional: r.regional, variants: r.variants, exclusives: r.exclusives, purified: r.purified,
  regionalOnly: r.regional_only, variantsOnly: r.variants_only,
  order: r.position ?? undefined,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

/**
 * @param {{ url: string, key: string, getAccessToken: () => Promise<string|null>,
 *           fetch?: typeof fetch }} cfg
 *   key : clé publiable du projet (sb_publishable_…). fetch : remplaçable dans les tests.
 * @returns {import('./adapter.js').StorageAdapter & { persistent: boolean }}
 */
export function createSupabaseAdapter({ url, key, getAccessToken, fetch: doFetch = fetch.bind(globalThis) }) {
  async function api(path, { method = 'GET', body, prefer } = {}) {
    const token = await getAccessToken();
    if (!token) throw new AuthRequiredError('Connecte-toi pour voir tes collections.');
    let res;
    try {
      res = await doFetch(`${url}/rest/v1/${path}`, {
        method,
        headers: {
          apikey: key,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(prefer && { Prefer: prefer }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      throw new StorageError('Pas de connexion au serveur. Vérifie ta connexion internet.', err);
    }
    const text = await res.text();
    if (!res.ok) {
      console.error(`Supabase ${method} ${path} → ${res.status}`, text);
      if (res.status === 401) throw new AuthRequiredError(undefined, text);
      if (res.status === 403 || text.includes('42501')) {
        throw new StorageError("La base refuse l'accès. Le script supabase/schema.sql a-t-il été exécuté ?", text);
      }
      if (res.status === 404 && text.includes('PGRST')) {
        throw new StorageError('Tables introuvables. Exécute supabase/schema.sql dans ton projet.', text);
      }
      throw new StorageError(`Le serveur a répondu par une erreur (${res.status}). Réessaie.`, text);
    }
    // 201 et 204 peuvent arriver sans corps : on ne lit le JSON que s'il y en a.
    return text ? JSON.parse(text) : null;
  }

  /** Lit toutes les lignes d'une requête, page par page, jusqu'à une page vide. */
  async function all(path) {
    const rows = [];
    for (let offset = 0; ; ) {
      const page = await api(`${path}&limit=${PAGE}&offset=${offset}`);
      if (!page.length) return rows;
      rows.push(...page);
      offset += page.length;
    }
  }

  return {
    persistent: true,

    async listCollections() {
      return (await all('collections?select=*&order=id')).map(toCollection).sort(byOrder);
    },

    async getCollection(id) {
      const rows = await api(`collections?id=eq.${encodeURIComponent(id)}&select=*`);
      return rows[0] ? toCollection(rows[0]) : null;
    },

    async saveCollection(c) {
      // Upsert : crée la collection, ou met à jour ses champs (sans toucher à sa position).
      const rows = await api('collections', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: toRow(c),
      });
      return toCollection(rows[0]);
    },

    async deleteCollection(id) {
      await api(`collections?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async reorderCollections(ids) {
      // Une requête par collection : largement suffisant pour quelques dizaines.
      await Promise.all(ids.map((id, i) => api(`collections?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH', body: { position: i },
      })));
    },

    async getCaught(collectionId) {
      const rows = await all(`caught?collection_id=eq.${encodeURIComponent(collectionId)}&select=entry_key&order=entry_key`);
      return new Set(rows.map((r) => r.entry_key));
    },

    async setCaught(collectionId, entryKey, caught) {
      if (caught) {
        await api('caught', {
          method: 'POST',
          prefer: 'resolution=ignore-duplicates,return=minimal',
          body: { collection_id: collectionId, entry_key: entryKey },
        });
      } else {
        await api(`caught?collection_id=eq.${encodeURIComponent(collectionId)}&entry_key=eq.${encodeURIComponent(entryKey)}`, { method: 'DELETE' });
      }
    },

    async exportAll() {
      const collections = await this.listCollections();
      const rows = await all('caught?select=collection_id,entry_key&order=collection_id,entry_key');
      const caught = Object.fromEntries(collections.map((c) => [c.id, []]));
      for (const r of rows) (caught[r.collection_id] ??= []).push(r.entry_key);
      return {
        app: 'pogo-dex', exportedAt: new Date().toISOString(), version: SCHEMA_VERSION,
        collections: Object.fromEntries(collections.map((c) => [c.id, c])), caught,
      };
    },

    async importAll(data) {
      if (!data || data.app !== 'pogo-dex' || data.version !== SCHEMA_VERSION
        || typeof data.collections !== 'object' || typeof data.caught !== 'object') {
        throw new StorageError("Ce fichier n'est pas une sauvegarde PoGo Dex valide.");
      }
      const db = upgrade({ collections: structuredClone(data.collections), caught: data.caught });
      // La base exige des identifiants UUID : les anciens identifiants reçoivent un équivalent.
      const ids = new Map(Object.keys(db.collections).map((id) => [id, UUID.test(id) ? id : newUuid()]));
      const sorted = Object.entries(db.collections).sort(([, a], [, b]) => byOrder(a, b));
      const payload = {
        collections: sorted.map(([oldId, c], i) => ({
          ...toRow({ ...c, id: ids.get(oldId) }),
          position: i, created_at: c.createdAt ?? null, updated_at: c.updatedAt ?? null,
        })),
        caught: Object.entries(db.caught)
          .filter(([oldId]) => ids.has(oldId))
          .flatMap(([oldId, keys]) => [...new Set(keys)].map((k) => ({ collection_id: ids.get(oldId), entry_key: k }))),
      };
      // Une seule fonction côté base, donc une seule transaction : tout ou rien.
      await api('rpc/replace_all', { method: 'POST', body: { payload } });
    },
  };
}

function newUuid() {
  const id = newId();
  if (!UUID.test(id)) throw new StorageError('Ce navigateur ne sait pas générer les identifiants requis.');
  return id;
}
