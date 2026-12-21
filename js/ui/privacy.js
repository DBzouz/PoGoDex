// Page « Données personnelles » : ce que l'app enregistre, où, pour qui, et comment l'effacer.
// Lisible sans être connecté, pour qu'un ami invité sache à quoi s'attendre avant d'entrer.

/** Date de la dernière mise à jour de ce texte (à changer quand le texte change). */
const UPDATED = '21 décembre 2026';

/**
 * @param {HTMLElement} root
 * @param {{ remote: boolean }} opts  remote : données en ligne (Supabase) ou seulement dans ce navigateur
 */
export function renderPrivacy(root, { remote }) {
  const stored = remote
    ? `<ul>
        <li><strong>Ton adresse e-mail</strong>, pour te connecter.</li>
        <li><strong>Ton mot de passe</strong>, chiffré par Supabase : personne ne peut le lire, pas même la personne qui gère l'app.</li>
        <li><strong>Tes collections</strong> : leur nom, leurs réglages, les Pokémon cochés et la date de chaque coche.</li>
      </ul>
      <p>Ces données sont hébergées par <strong>Supabase</strong>, sur des serveurs situés en <strong>Irlande</strong> (Union européenne).</p>`
    : `<p>Rien n'est envoyé en ligne : tes collections et tes coches restent <strong>dans ce navigateur</strong>.</p>`;

  root.innerHTML = `
    <article class="prose">
      <a class="back" href="#/">← Retour</a>
      <h1>Données personnelles</h1>
      <p class="lead">PoGo Dex est une app personnelle et gratuite, partagée entre amis. Pas de publicité,
        pas de pisteur, pas de cookie. Elle n'est pas liée à Niantic, Nintendo ni The Pokémon Company.</p>

      <h2>Ce qui est enregistré</h2>
      ${stored}

      <h2>Sur ton appareil</h2>
      <p>L'app range quelques réglages dans ton navigateur (stockage local, pas de cookie) :
        ${remote ? 'ta connexion, ' : ''}le thème clair ou sombre, l'onglet et la région choisis dans chaque collection,
        et le choix « Plus tard » de l'aide à l'installation.</p>

      ${remote ? `<h2>Qui y a accès</h2>
      <p>Toi, dans l'app : chaque compte ne voit que ses propres collections, c'est vérifié par le serveur.
        La personne qui gère l'app (celle qui t'a invité) peut voir ton e-mail et tes collections dans Supabase.
        Elle ne s'en sert que pour l'entretien : créer ton compte, réinitialiser ton mot de passe. Rien n'est vendu ni partagé.</p>` : ''}

      <h2>Autres services</h2>
      <p>Le site est hébergé par <strong>GitHub Pages</strong>. Les images des Pokémon viennent de Pokémon GO Hub
        (db.pokemongohub.net), godex.site, margxt.fr et GitHub (PokeAPI). Comme pour tout site, ces services voient
        l'adresse IP de ton appareil quand ils envoient une page ou une image. Ils ne reçoivent ni ton e-mail ni tes collections.</p>

      ${remote ? `<h2>Combien de temps</h2>
      <p>Tant que ton compte existe. Quand tu le supprimes, tout est effacé immédiatement.</p>` : ''}

      <h2>Tes droits</h2>
      <ul>
        <li><strong>Emporter tes données</strong> : bouton « Exporter », qui télécharge un fichier avec toutes tes collections.</li>
        <li><strong>Les corriger</strong> : coche, décoche, renomme ou supprime une collection quand tu veux.</li>
        ${remote
          ? '<li><strong>Tout effacer</strong> : « Compte », puis « Supprimer mon compte ». Ton e-mail, ton mot de passe, tes collections et tes coches disparaissent aussitôt.</li>'
          : '<li><strong>Tout effacer</strong> : supprime tes collections, ou efface les données de ce site dans les réglages de ton navigateur.</li>'}
      </ul>
      <p>Une question ? Demande directement à la personne qui t'a invité. Tu peux aussi saisir la
        <a href="https://www.cnil.fr/fr/plaintes" rel="noopener" target="_blank">CNIL</a>.</p>

      <p class="updated">Mis à jour le ${UPDATED}.</p>
    </article>`;
}
