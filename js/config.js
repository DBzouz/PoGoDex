// Choix du backend de stockage. 'local' = navigateur uniquement.
// Aucune clé ici : ce fichier est versionné. Les valeurs Supabase (url, clé publiable)
// vont dans js/config.local.js, ignoré par git (modèle : js/config.local.example.js).
export const CONFIG = {
  storage: 'local',
  supabase: { url: '', publishableKey: '' },
};

/** Configuration effective : CONFIG, complétée par js/config.local.js s'il existe. */
export async function loadConfig() {
  let local = {};
  try {
    ({ LOCAL_CONFIG: local = {} } = await import('./config.local.js'));
  } catch {
    // Pas de fichier local : on reste en stockage navigateur.
  }
  return {
    ...CONFIG,
    ...local,
    supabase: { ...CONFIG.supabase, ...local.supabase },
  };
}
