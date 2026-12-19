// Rafraîchit data/gohub-forms.json (« Autres formes ») depuis Pokémon GO Hub.
//
// Mode d'emploi : ouvrir https://db.pokemongohub.net/fr/pokedex/kanto, ouvrir la console
// développeur, coller ce fichier, valider. Le JSON est copié dans le presse-papiers (Chrome)
// ou affiché dans la console. Y remplacer les clés "forms" et "base" de data/gohub-forms.json
// (garder "ingameForms" : Zarbi et Spinda, tenus à la main), puis lancer
// python3 scripts/build_pokedex.py
//
// On garde toutes les formes des pages régionales sauf Méga, Dynamax, Gigamax, Primo et les
// formes régionales (déjà gérées ailleurs), plus la ligne de l'espèce quand elle est listée.
(async () => {
  const REGIONS = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos', 'alola', 'galar', 'paldea'];
  const SPECIAL = /^(Mega|Dynamax|Gigantamax|Primal|Alola|Galarian|Hisuian|Paldea)/;
  const parse = async (url) => new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/html');

  const rows = [];
  for (const region of REGIONS) {
    const doc = await parse(`/fr/pokedex/${region}`);
    for (const tr of doc.querySelectorAll('table tbody tr')) {
      const td = tr.querySelectorAll('td');
      const a = tr.querySelector('a[href*="/pokemon/"]');
      if (!a || td.length < 4) continue;
      const slug = decodeURIComponent(a.getAttribute('href').split('/pokemon/')[1]);
      if (rows.some((r) => r.slug === slug)) continue; // une forme peut être sur deux pages
      rows.push({
        slug,
        name: a.querySelector('[data-pokemon-chip-name]')?.textContent.trim(),
        shiny: !!td[2].querySelector('img'),
        released: td[3].querySelector('img')?.getAttribute('alt') === 'Yes',
      });
    }
  }
  if (rows.length < 1000) throw new Error(`Seulement ${rows.length} lignes lues : la structure du site a peut-être changé.`);

  const forms = rows.filter((r) => r.slug.includes('-') && !SPECIAL.test(r.slug.slice(r.slug.indexOf('-') + 1)));
  const dexes = new Set(forms.map((r) => parseInt(r.slug, 10)));
  const out = JSON.stringify({
    source: `https://db.pokemongohub.net/fr/pokedex/<region> (9 régions), lu le ${new Date().toLocaleDateString('fr-FR')}`,
    _aide: 'Formes d\'espèces listées par GO Hub (hors Méga, Dynamax, Gigamax, Primo et formes régionales).',
    forms,
    base: rows.filter((r) => !r.slug.includes('-') && dexes.has(parseInt(r.slug, 10))),
  }, null, 1);
  try { await navigator.clipboard.writeText(out); console.log(`${forms.length} formes copiées dans le presse-papiers.`); }
  catch { console.log(out); }
})();
