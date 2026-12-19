// Connexion Supabase sans SDK : lien magique (e-mail, sans mot de passe) ou compte Google.
// Flux « implicite » : le lien reçu par e-mail, comme le retour de Google, ramène sur l'app
// avec la session dans l'adresse (#access_token=…). On la range dans localStorage, puis on
// efface l'adresse.
// Le jeton d'accès dure une heure ; il est renouvelé avec le jeton de rafraîchissement.
import { StorageError } from './storage/adapter.js';

export const SESSION_KEY = 'pogodex:session';
const MARGIN_S = 60; // renouvelle le jeton une minute avant son expiration

/**
 * Lit le retour de connexion (lien magique ou Google) dans l'adresse.
 * @param {string} hash  location.hash, ou location.search (Google y met parfois ses erreurs)
 * @returns {null | { session: Session } | { error: string }}
 *
 * @typedef {{ access_token: string, refresh_token: string, expires_at: number }} Session
 */
export function parseAuthHash(hash) {
  const params = new URLSearchParams(hash.replace(/^[#?]/, ''));
  if (params.has('error') || params.has('error_code')) {
    const code = params.get('error_code');
    return {
      error: code === 'otp_expired'
        ? 'Ce lien a expiré ou a déjà servi (un lien ne marche qu’une fois, sur un seul appareil). Demande un nouveau lien.'
        : `Connexion impossible : ${params.get('error_description') ?? params.get('error')}.`,
    };
  }
  const access = params.get('access_token');
  const refresh = params.get('refresh_token');
  if (!access || !refresh) return null;
  const expiresAt = Number(params.get('expires_at'))
    || Math.floor(Date.now() / 1000) + (Number(params.get('expires_in')) || 3600);
  return { session: { access_token: access, refresh_token: refresh, expires_at: expiresAt } };
}

/** Contenu (non vérifié) d'un jeton JWT : sert seulement à afficher l'e-mail. */
export function jwtClaims(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return {};
  }
}

/**
 * @param {{ url: string, key: string, fetch?: typeof fetch, storage?: Storage }} cfg
 */
export function createAuth({ url, key, fetch: doFetch = fetch.bind(globalThis), storage = localStorage }) {
  let refreshing = null;

  // Relu à chaque fois : un autre onglet a pu renouveler la session entre-temps.
  const load = () => {
    try { return JSON.parse(storage.getItem(SESSION_KEY)); } catch { return null; }
  };
  const save = (s) => storage.setItem(SESSION_KEY, JSON.stringify({
    access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at,
  }));
  const clear = () => storage.removeItem(SESSION_KEY);

  async function call(path, body) {
    let res;
    try {
      res = await doFetch(`${url}/auth/v1/${path}`, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new StorageError('Pas de connexion au serveur. Vérifie ta connexion internet.', err);
    }
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  async function refresh(session) {
    const { res, data } = await call('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    if (!res.ok || !data.access_token) {
      // Jeton refusé (déconnecté ailleurs, compte supprimé…) : il faut se reconnecter.
      if (res.status >= 400 && res.status < 500) clear();
      return null;
    }
    const next = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    };
    save(next);
    return next;
  }

  return {
    /** Range la session reçue par le lien magique. */
    setSession(session) { save(session); },

    /** E-mail du compte connecté, ou null. */
    get email() {
      const s = load();
      return s ? jwtClaims(s.access_token).email ?? null : null;
    },

    get signedIn() { return Boolean(load()); },

    /** Envoie le lien de connexion. Crée le compte à la première demande. */
    async sendMagicLink(email, redirectTo) {
      const { res, data } = await call(`otp?redirect_to=${encodeURIComponent(redirectTo)}`, { email, create_user: true });
      if (res.ok) return;
      if (res.status === 429) {
        throw new StorageError("Un lien vient d'être envoyé. Attends une minute avant d'en redemander un, et regarde d'abord dans ta boîte mail.");
      }
      console.error('Supabase otp', res.status, data);
      throw new StorageError(res.status === 400 || res.status === 422
        ? "Cette adresse e-mail n'est pas acceptée. Vérifie-la."
        : `Envoi du lien impossible (${res.status}). Réessaie.`);
    },

    /** Jeton valide pour l'API, renouvelé si besoin ; null si déconnecté. */
    async getAccessToken() {
      const s = load();
      if (!s) return null;
      if (s.expires_at - MARGIN_S > Date.now() / 1000) return s.access_token;
      // Une seule demande de renouvellement à la fois, même si plusieurs requêtes attendent.
      refreshing ??= refresh(s).finally(() => { refreshing = null; });
      return (await refreshing)?.access_token ?? null;
    },

    /** Fournisseurs activés dans le projet ({ google: true, … }), {} si inconnu. */
    async providers() {
      try {
        const res = await doFetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
        return res.ok ? (await res.json()).external ?? {} : {};
      } catch {
        return {};
      }
    },

    /** Adresse qui lance la connexion avec un fournisseur (Google) et revient sur l'app. */
    oauthUrl(provider, redirectTo) {
      return `${url}/auth/v1/authorize?provider=${encodeURIComponent(provider)}&redirect_to=${encodeURIComponent(redirectTo)}`;
    },

    async signOut() {
      const s = load();
      clear();
      if (!s) return;
      // Révoque aussi la session côté serveur ; sans réseau, la déconnexion locale suffit.
      await doFetch(`${url}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${s.access_token}` },
      }).catch(() => {});
    },
  };
}
