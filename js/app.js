// Point d'entrée : choix du stockage, routeur par hash, actions globales.
import { loadConfig } from './config.js';
import { createLocalAdapter } from './storage/local.js';
import { seedIfEmpty } from './domain/collections.js';
import { renderHome } from './ui/home.js';
import { renderCollection } from './ui/collection.js';
import { askNewCollection, confirmDialog } from './ui/dialogs.js';
import { toast, userMessage } from './ui/dom.js';
// Import statique : le module écoute tout de suite la proposition d'installation d'Android.
import { maybeShowInstallHint, setupInstallLink } from './ui/install-hint.js';

const root = document.getElementById('app');
const CONFIG = await loadConfig();
const remote = CONFIG.storage === 'supabase';
/** Connexion Supabase (null en mode local). */
let auth = null;
/** Message à afficher sur l'écran de connexion (lien expiré…). */
let authError = null;
/** Retour d'un lien « mot de passe oublié » : ouvrir la fenêtre Compte pour en choisir un. */
let passwordRecovery = false;

async function createStore() {
  if (!remote) return createLocalAdapter();
  const { url } = CONFIG.supabase;
  const key = CONFIG.supabase.publishableKey || CONFIG.supabase.anonKey;
  if (!url || !key) {
    root.innerHTML = `<div class="empty"><strong>Configuration incomplète.</strong>
      Renseigne <code>url</code> et <code>publishableKey</code> dans <code>js/config.local.js</code>.</div>`;
    return null;
  }
  const [{ createAuth, parseAuthHash }, { createSupabaseAdapter }] = await Promise.all([
    import('./auth.js'), import('./storage/supabase.js'),
  ]);
  auth = createAuth({ url, key });
  // Retour du lien magique ou de Google : on garde la session et on efface les jetons de l'adresse.
  const back = parseAuthHash(location.hash) ?? parseAuthHash(location.search);
  if (back) {
    history.replaceState(null, '', `${location.pathname}${location.search}#/`);
    if ('session' in back) {
      auth.setSession(back.session);
      passwordRecovery = back.type === 'recovery';
    } else {
      authError = back.error;
    }
  }
  return createSupabaseAdapter({ url, key, getAccessToken: () => auth.getAccessToken() });
}

const store = await createStore();

// ---------- Compte (mode Supabase) ----------
const accountBtn = document.getElementById('account-btn');

function updateAccountUi() {
  const signedIn = Boolean(auth?.signedIn);
  accountBtn.hidden = !signedIn;
  if (signedIn) accountBtn.title = `Compte : ${auth.email ?? 'compte Supabase'}`;
  // Sans connexion, il n'y a rien à exporter ni où importer.
  for (const id of ['export-btn', 'import-btn']) document.getElementById(id).hidden = Boolean(auth) && !signedIn;
}

async function showLogin(error) {
  const { renderLogin } = await import('./ui/login.js');
  updateAccountUi();
  renderLogin(root, { auth, error, onSignedIn: afterSignIn });
  document.title = 'Connexion · PoGo Dex';
}

/** Connexion par mot de passe réussie (pas de rechargement de page, contrairement au lien). */
async function afterSignIn() {
  updateAccountUi();
  await offerLocalMigration();
  location.hash = '#/';
  await route();
}

async function showAccount({ recovery = false } = {}) {
  const [{ openAccount }, { MIN_PASSWORD }] = await Promise.all([import('./ui/account.js'), import('./auth.js')]);
  openAccount({ auth, minLength: MIN_PASSWORD, onSignOut: signOut, onDeleteAccount: deleteAccount, recovery });
}

async function signOut() {
  await auth.signOut();
  toast('Tu es déconnecté.');
  location.hash = '#/';
  await route();
}

/** Suppression définitive du compte, après confirmation. */
async function deleteAccount() {
  const email = auth.email;
  const ok = await confirmDialog({
    title: 'Supprimer ton compte ?',
    message: `Le compte ${email ?? ''} sera supprimé avec toutes ses collections et toutes ses coches. `
      + 'C’est définitif : personne ne pourra les récupérer. '
      + 'Si tu veux les garder, annule et utilise d’abord « Exporter ».',
    confirmLabel: 'Supprimer définitivement',
    danger: true,
  });
  if (!ok) return;
  // Préférences d'affichage de ses collections, rangées sur cet appareil : on les efface aussi.
  const ids = await store.listCollections().then((list) => list.map((c) => c.id)).catch(() => []);
  try {
    await auth.deleteAccount();
  } catch (err) {
    toast(userMessage(err), { error: true });
    return;
  }
  try {
    for (const id of ids) localStorage.removeItem(`pogodex:view:${id}`);
    localStorage.removeItem(`pogodex:migration:${email}`);
  } catch { /* stockage indisponible : rien à effacer */ }
  toast('Ton compte et toutes tes données ont été supprimés.');
  location.hash = '#/';
  await route();
}

/**
 * Première connexion : si le compte est vide et que ce navigateur a des collections,
 * propose de les envoyer en ligne. Les données du navigateur restent en place.
 */
async function offerLocalMigration() {
  const flag = `pogodex:migration:${auth.email}`;
  try {
    if (localStorage.getItem(flag)) return;
    const local = createLocalAdapter();
    const mine = await local.listCollections();
    if (!mine.length || (await store.listCollections()).length) return;
    const ok = await confirmDialog({
      title: 'Envoyer tes collections en ligne ?',
      message: `Ce navigateur contient ${mine.length} collection${mine.length > 1 ? 's' : ''} : `
        + `${mine.map((c) => `« ${c.name} »`).join(', ')}. `
        + 'Les copier dans ton compte pour les retrouver sur tous tes appareils ? Elles restent aussi dans ce navigateur. '
        + 'Si ce ne sont pas les bonnes (données d’exemple), refuse et utilise plutôt Importer avec ta sauvegarde.',
      confirmLabel: 'Envoyer',
    });
    localStorage.setItem(flag, ok ? 'envoyé' : 'refusé');
    if (!ok) return;
    await store.importAll(await local.exportAll());
    toast('Tes collections sont maintenant dans ton compte.');
  } catch (err) {
    localStorage.removeItem(flag); // échec : on reproposera au prochain chargement
    if (!err?.authRequired) toast(userMessage(err), { error: true });
  }
}

// ---------- Routeur ----------
async function route({ focus = true } = {}) {
  const match = location.hash.match(/^#\/c\/(.+)$/);
  root.style.removeProperty('--c');
  // Page « Données personnelles » : lisible aussi sans être connecté (avant de créer son compte).
  if (location.hash === '#/donnees') {
    const { renderPrivacy } = await import('./ui/privacy.js');
    updateAccountUi();
    renderPrivacy(root, { remote });
    document.title = 'Données personnelles · PoGo Dex';
    if (focus) root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return;
  }
  if (auth && !auth.signedIn) {
    await showLogin(authError);
    authError = null;
    return;
  }
  updateAccountUi();
  try {
    if (match) {
      const found = await renderCollection(root, {
        store,
        id: decodeURIComponent(match[1]),
        onDelete: deleteCollection,
      });
      if (!found) {
        toast('Cette collection est introuvable.', { error: true });
        location.hash = '#/';
        return;
      }
      document.title = `${root.querySelector('h1').textContent} · PoGo Dex`;
    } else {
      await renderHome(root, { store, onCreate: createCollection });
      document.title = 'PoGo Dex';
    }
    if (focus) root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (err) {
    if (err?.authRequired) {
      await showLogin(err.message);
      return;
    }
    root.innerHTML = `<div class="empty"><strong>Oups.</strong>${userMessage(err)}</div>`;
  }
}

// ---------- Actions ----------
async function createCollection() {
  const col = await askNewCollection();
  if (!col) return;
  try {
    await store.saveCollection(col);
    toast(`Collection « ${col.name} » créée.`);
    location.hash = `#/c/${encodeURIComponent(col.id)}`;
  } catch (err) {
    toast(userMessage(err), { error: true });
  }
}

async function deleteCollection(col) {
  const ok = await confirmDialog({
    title: 'Supprimer cette collection ?',
    message: `« ${col.name} » et toutes ses cases cochées seront définitivement effacées ${remote ? 'de ton compte' : 'de ce navigateur'}.`,
    confirmLabel: 'Supprimer',
    danger: true,
  });
  if (!ok) return;
  try {
    await store.deleteCollection(col.id);
    toast('Collection supprimée.');
    location.hash = '#/';
  } catch (err) {
    toast(userMessage(err), { error: true });
  }
}

async function exportBackup() {
  try {
    const data = await store.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `pogo-dex-${new Date().toISOString().slice(0, 10)}.json`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Sauvegarde téléchargée.');
  } catch (err) {
    toast(userMessage(err), { error: true });
  }
}

async function importBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    const ok = await confirmDialog({
      title: 'Remplacer tes données ?',
      message: 'Toutes tes collections actuelles seront remplacées par celles du fichier.',
      confirmLabel: 'Importer',
    });
    if (!ok) return;
    await store.importAll(data);
    toast('Sauvegarde importée.');
    location.hash = '#/';
    await route();
  } catch (err) {
    toast(err instanceof SyntaxError ? "Ce fichier n'est pas un JSON valide." : userMessage(err), { error: true });
  }
}

function toggleTheme() {
  const html = document.documentElement;
  const isDark = html.dataset.theme
    ? html.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  html.dataset.theme = isDark ? 'light' : 'dark';
  try { localStorage.setItem('pogodex:theme', html.dataset.theme); } catch { /* thème non mémorisé, sans gravité */ }
}

// ---------- Branchements ----------
document.getElementById('theme-btn').addEventListener('click', toggleTheme);
accountBtn.addEventListener('click', () => showAccount());
document.getElementById('export-btn').addEventListener('click', exportBackup);
const fileInput = document.getElementById('import-file');
document.getElementById('import-btn').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) importBackup(fileInput.files[0]);
  fileInput.value = '';
});

// "/" place le curseur dans la recherche, comme sur beaucoup de sites.
document.addEventListener('keydown', (ev) => {
  const search = document.getElementById('search-input');
  if (ev.key === '/' && search && document.activeElement !== search && !ev.target.closest('input, textarea, dialog')) {
    ev.preventDefault();
    search.focus();
  }
});

window.addEventListener('hashchange', () => route());

if (store && !remote) {
  try {
    if (await seedIfEmpty(store)) toast('Données d’exemple chargées : coche tes Pokémon !');
  } catch (err) {
    toast(userMessage(err), { error: true });
  }
  if (!store.persistent) {
    toast('Stockage du navigateur indisponible : tes coches seront perdues à la fermeture.', { error: true });
  }
}
if (store && auth?.signedIn) await offerLocalMigration();
if (store) await route({ focus: false });
// Aide à l'installation sur téléphone, après un court délai pour ne pas gêner le premier affichage.
setupInstallLink({ remote });
setTimeout(() => maybeShowInstallHint({ remote }), 1500);
if (store && passwordRecovery && auth.signedIn) await showAccount({ recovery: true });
