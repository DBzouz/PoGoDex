// Modèle de configuration locale. Pour t'en servir :
//   1. copie ce fichier sous le nom js/config.local.js (même dossier) ;
//   2. remplis-le avec les valeurs de ton projet Supabase.
// js/config.local.js est listé dans .gitignore : il ne part jamais sur GitHub.
//
// url : l'adresse du projet, de la forme https://xxxxxxxx.supabase.co
// publishableKey : la clé publiable (Project Settings > API Keys), qui commence par
//   sb_publishable_. Elle est faite pour être visible dans une app web.
// La clé secrète (sb_secret_…) donne tous les droits sur ta base : elle ne doit
// jamais se trouver dans l'app, ni dans ce fichier.
export const LOCAL_CONFIG = {
  storage: 'supabase',
  supabase: {
    url: 'https://TON-PROJET.supabase.co',
    publishableKey: 'sb_publishable_A_REMPLACER',
  },
};
