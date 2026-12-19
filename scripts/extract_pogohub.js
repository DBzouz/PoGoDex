// Rafraîchit data/pogohub-snapshot.json depuis Pokémon GO Hub.
//
// Mode d'emploi :
//   1. Ouvrir https://db.pokemongohub.net/fr/tools/pokedex dans Chrome/Safari.
//   2. Ouvrir la console développeur (Cmd+Option+J sur Chrome, Cmd+Option+C sur Safari).
//   3. Coller tout ce fichier, valider. Le JSON est copié dans le presse-papiers (Chrome)
//      ou affiché dans la console.
//   4. Le coller dans data/pogohub-snapshot.json, puis lancer :
//        python3 scripts/build_pokedex.py
//
// Le script lit les 9 pages régionales (colonnes « Chromatique » et « Sortie ») et la page
// « Meilleurs Obscurs ». Il doit tourner dans le navigateur : le site est protégé contre
// les requêtes automatiques hors navigateur.
(async () => {
  const REGIONS = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos', 'alola', 'galar', 'paldea'];
  const parse = async (url) => new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/html');

  const rows = [];
  for (const region of REGIONS) {
    const doc = await parse(`/fr/pokedex/${region}`);
    for (const tr of doc.querySelectorAll('table tbody tr')) {
      const td = tr.querySelectorAll('td');
      const a = tr.querySelector('a[href*="/pokemon/"]');
      if (!a || td.length < 4) continue;
      const slug = decodeURIComponent(a.getAttribute('href').split('/pokemon/')[1]);
      rows.push({
        slug,
        dex: parseInt(slug, 10),
        suffix: slug.includes('-') ? slug.slice(slug.indexOf('-') + 1) : '',
        name: a.querySelector('[data-pokemon-chip-name]')?.textContent.trim(),
        shiny: !!td[2].querySelector('img'),
        released: td[3].querySelector('img')?.getAttribute('alt') === 'Yes',
      });
    }
  }
  if (rows.length < 1000) throw new Error(`Seulement ${rows.length} lignes lues : la structure du site a peut-être changé.`);

  const SPECIAL = /^(Mega|Dynamax|Gigantamax|Primal)/;
  const notReleased = [];
  const noShiny = [];
  for (let dex = 1; dex <= 1025; dex++) {
    const forms = rows.filter((r) => r.dex === dex);
    const plain = forms.find((r) => r.suffix === '');
    const candidates = plain ? [plain] : forms.filter((r) => !SPECIAL.test(r.suffix));
    if (!candidates.some((r) => r.released)) { notReleased.push(dex); continue; }
    if (!candidates.some((r) => r.released && r.shiny)) noShiny.push(dex);
  }

  // Une même forme peut apparaître sur deux pages régionales (Amovénus : Hisui et Paldea).
  const dedup = (list) => list.filter((x, i) => list.findIndex((y) => y.slug === x.slug) === i);
  const shadowHtml = await (await fetch('/fr/best/shadow-pokemon')).text();
  const snapshot = {
    source: 'https://db.pokemongohub.net/fr/tools/pokedex (pages /fr/pokedex/<region>, colonnes Chromatique et Sortie)',
    extractedAt: new Date().toISOString().slice(0, 10),
    notReleased,
    noShiny,
    dynamax: [...new Set(rows.filter((r) => r.suffix === 'Dynamax' && r.released).map((r) => r.dex))],
    // Méga, Gigamax et fusions : sorties ou non (les non sorties s'affichent en « à venir »).
    gigantamax: dedup(rows.filter((r) => r.suffix.startsWith('Gigantamax')))
      .map((r) => ({ dex: r.dex, variant: r.suffix, name: r.name, shiny: r.shiny, released: r.released })),
    mega: dedup(rows.filter((r) => /^(Mega|Primal)/.test(r.suffix)))
      .map((r) => ({ dex: r.dex, variant: r.suffix, name: r.name.replace('’', "'"), shiny: r.shiny, released: r.released })),
    fusion: dedup(rows.filter((r) => /^(Black|White|Dusk_Mane|Dawn_Wings|Ultra|Ice_Rider|Shadow_Rider)$/.test(r.suffix)))
      .map((r) => ({ dex: r.dex, variant: r.suffix, name: r.name.replace('’', "'"), shiny: r.shiny, released: r.released })),
    regional: rows.filter((r) => /^(Alola|Galarian|Hisuian|Paldea)/.test(r.suffix) && r.released)
      .map((r) => ({ dex: r.dex, variant: r.suffix, name: r.name.replace('’', "'"), shiny: r.shiny })),
    bestShadows:[...new Set([...shadowHtml.matchAll(/(\d{1,4})-Shadow/g)].map((m) => +m[1]))].sort((a, b) => a - b),
  };

  const json = JSON.stringify(snapshot, null, 1);
  if (typeof copy === 'function') { copy(json); console.log('JSON copié dans le presse-papiers.'); }
  console.log(json);
})();
