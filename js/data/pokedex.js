// Construit la liste des "entrées" collectionnables : une espèce ou une forme
// (Méga, Gigamax) = une entrée avec une clé stable, utilisée par le stockage.
// Les données viennent de pokedex.generated.js (voir scripts/build_pokedex.py) ;
// les corrections manuelles se font dans data/overrides.json, pas ici.
import { SPECIES, FORMS, VARIANTS, COSTUMES, TYPE_LABELS } from './pokedex.generated.js';

export { TYPE_LABELS };

/**
 * Régions du jeu Pokémon GO. 1 à 9 suivent les générations ; Hisui et « Inconnu »
 * n'ont pas de génération à elles, elles reçoivent donc 10 et 11. Ces numéros sont
 * mémorisés (dernière région choisie) : ne pas les changer.
 */
export const REGIONS = {
  1: 'Kanto', 2: 'Johto', 3: 'Hoenn', 4: 'Sinnoh', 5: 'Unys',
  6: 'Kalos', 7: 'Alola', 8: 'Galar', 10: 'Hisui', 9: 'Paldea', 11: 'Inconnu',
};
/** Ordre d'affichage des régions (Hisui entre Galar et Paldea, comme dans le jeu). */
export const REGION_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 10, 9, 11];

const HISUI = 10;
const UNKNOWN = 11;
/**
 * Région de jeu d'une entrée. Par défaut celle de sa génération, sauf :
 * Cerbyllin à Amovénus (899-905) et les formes de Hisui → Hisui ;
 * Meltan et Melmetal (808-809), découverts dans Pokémon GO → Inconnu.
 */
function zoneOf(entry) {
  if (entry.dex === 808 || entry.dex === 809) return UNKNOWN;
  if (entry.dex >= 899 && entry.dex <= 905) return HISUI;
  if (entry.form === 'regional' && entry.region === 'Hisui') return HISUI;
  return entry.gen;
}

const SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home';
// Images Pokémon GO Hub : Méga, Gigamax et fusions (y compris celles pas encore sorties,
// que PokeAPI n'a pas toujours).
const GOHUB_BASE = 'https://db.pokemongohub.net/images/pokemon';
const GOHUB_INGAME = 'https://db.pokemongohub.net/images/ingame/normal';
// Images godex.site : Pokémon costumés (chapeaux, tenues), absents de PokeAPI.
const GODEX_BASE = 'https://godex.site/images/pokemons';

export function spriteUrl(entry, { shiny = false } = {}) {
  // Costume sans version chromatique (les clones) : on montre l'image normale.
  if (entry.form === 'costume' && entry.shiny === false) shiny = false;
  // GO Hub d'abord. Icône du jeu (Zarbi, Spinda, costumes) : chromatique en ".s.icon.png".
  if (entry.goIcon) return `${GOHUB_INGAME}/${entry.goIcon}${shiny ? '.s' : ''}.icon.png`;
  if (entry.goHub) return `${GOHUB_BASE}/${shiny ? 'shiny/' : ''}${entry.goHub}.webp`;
  // Costumes introuvables sur GO Hub : margxt.fr (adresse complète, chromatique en "-shiny"), sinon godex.
  if (entry.imageUrl) return `${entry.imageUrl}${shiny ? '-shiny' : ''}.webp`;
  if (entry.godex) return `${GODEX_BASE}/${shiny ? 'shiny' : 'regular'}/${entry.godex}.webp`;
  return `${SPRITE_BASE}/${shiny ? 'shiny/' : ''}${entry.spriteId}.png`;
}

/**
 * @typedef {Object} Entry
 * @property {string} key       clé stable ("6", "6-mega-2", "3-gmax", "37-alola")
 * @property {number} dex
 * @property {boolean} released  sorti dans Pokémon GO (sinon visible mais non cochable)
 * @property {string} name
 * @property {number} gen       pour une forme régionale : génération de sa région (Goupix d'Alola = 7)
 * @property {number} zone      région de jeu pour le filtre (clé de REGIONS) : comme gen, sauf Hisui et Inconnu
 * @property {string[]} types
 * @property {'base'|'regional'|'variant'|'mega'|'gmax'|'costume'} form
 * @property {string} [variant]  variantes et costumes : nom de la forme ("Mer Orient", "Sacha")
 * @property {boolean} [hasVariants]  espèce de base dont les formes existent aussi une par une
 * @property {boolean} [battle]  forme qui n'apparaît qu'en combat (Exagide Forme Assaut, Mimiqui Démasquée…)
 * @property {string} [region]  formes régionales uniquement : "Alola", "Galar", "Hisui", "Paldea"
 * @property {number|string} spriteId  sprite PokeAPI HOME
 * @property {string} [goHub]  image GO Hub (prioritaire) : "6-mega-x", "898-ice-rider"
 * @property {string} [goIcon]  icône du jeu sur GO Hub (Zarbi, Spinda) : "pm201.fUNOWN_A"
 * @property {string} [godex]  image godex.site des costumes : "0025_ash-male"
 * @property {string} [imageUrl]  image complète sans extension (costumes absents de godex)
 * @property {boolean} shiny     version chromatique sortie
 * @property {boolean} shadow    version obscure sortie
 * @property {boolean} dynamax
 * @property {boolean} [dynamaxOnly]  sorti seulement en Dynamax (Wushours, Shifours) : « pas encore sorti » ailleurs
 * @property {boolean} [dynamaxByForm]  espèce dont seules certaines formes sont listées en Dynamax (une case par forme)
 * @property {boolean} mythical  fabuleux (non échangeable, donc jamais chanceux)
 * @property {boolean} legendary
 * @property {string|null} exclusive        exclusivité régionale : zone où il apparaît (null sinon)
 * @property {boolean} exclusiveByForm      true si seules certaines formes sont régionales
 */

function buildEntries() {
  const bySpecies = new Map(SPECIES.map((s) => [s.dex, s]));
  /** @type {Entry[]} */
  const entries = [];

  // Toutes les espèces, sorties ou non : les non sorties s'affichent mais ne se cochent pas.
  // Leur clé ("1025") est déjà la bonne le jour où elles sortent.
  for (const s of SPECIES) {
    entries.push({
      key: String(s.dex),
      dex: s.dex,
      name: s.name,
      released: s.released,
      gen: s.gen,
      types: s.types,
      form: 'base',
      spriteId: s.dex,
      goHub: s.goHub,
      shiny: s.shiny,
      shadow: s.shadow,
      dynamax: s.dynamax,
      dynamaxByForm: Boolean(s.dynamaxByForm),
      dynamaxOnly: Boolean(s.dynamaxOnly),
      mythical: s.mythical,
      legendary: s.legendary,
      exclusive: s.exclusive,
      exclusiveByForm: s.exclusiveByForm,
      hasVariants: VARIANTS.some((v) => v.dex === s.dex),
    });
  }

  // Variantes de forme : chaque style, couleur, motif ou coupe devient une entrée.
  VARIANTS.forEach((v, i) => {
    const s = bySpecies.get(v.dex);
    if (!s) return;
    entries.push({
      key: v.key,
      dex: v.dex,
      name: s.name,
      released: s.released && v.released !== false,
      goHub: v.goHub,
      goIcon: v.goIcon,
      variant: v.label,
      battle: Boolean(v.battle),
      dynamaxOnly: Boolean(s.dynamaxOnly),
      gen: s.gen,
      types: v.types,
      form: 'variant',
      spriteId: v.spriteId,
      shiny: v.shiny ?? s.shiny,
      shadow: Boolean(v.shadow), // data/shadow.json : Giratina Forme Alternative, Darumacho Mode Normal…
      dynamax: Boolean(v.dynamax), // seulement les formes listées une par une (Salarsen Aigüe et Grave)
      mythical: s.mythical,
      legendary: s.legendary,
      exclusive: v.exclusive,
      exclusiveByForm: false,
      order: i, // garde l'ordre du fichier de données : forme par défaut en premier
    });
  });

  for (const f of FORMS) {
    const s = bySpecies.get(f.dex);
    if (!s) continue;
    // La clé vient du build : figée pour les Méga/Gigamax historiques ("6-mega", "6-mega-2"),
    // car elle est déjà stockée chez l'utilisateur.
    entries.push({
      released: f.released ?? true,
      goHub: f.goHub,
      goIcon: f.goIcon,
      key: f.key,
      dex: f.dex,
      name: f.name,
      gen: f.gen ?? s.gen,
      types: f.types ?? s.types,
      form: f.form,
      region: f.region,
      spriteId: f.spriteId,
      shiny: f.shiny,
      shadow: Boolean(f.shadow), // formes régionales obscures sorties (Rattata d'Alola…), d'après data/shadow.json
      dynamax: f.form === 'gmax' || Boolean(f.dynamax), // Gigamax, ou forme régionale Dynamax
      mythical: s.mythical,
      legendary: s.legendary,
      exclusive: f.exclusive ?? null,
      exclusiveByForm: false,
    });
  }

  // Costumes : une case par tenue, uniquement dans les collections de type Costume.
  COSTUMES.forEach((c, i) => {
    const s = bySpecies.get(c.dex);
    if (!s) return;
    entries.push({
      key: c.key,
      dex: c.dex,
      name: s.name,
      released: true, // godex et margxt ne listent que des costumes déjà apparus
      godex: c.image,
      imageUrl: c.imageUrl,
      goIcon: c.goIcon,
      goHub: c.goHub,
      variant: c.label,
      region: c.region ?? undefined,
      gen: c.gen,
      types: s.types,
      form: 'costume',
      spriteId: c.dex,
      shiny: c.shiny ?? s.shiny, // approximation, sauf costumes connus sans chromatique (clones)
      shadow: false,
      dynamax: false,
      mythical: s.mythical,
      legendary: s.legendary,
      exclusive: null,
      exclusiveByForm: false,
      order: i,
    });
  });

  // Tri par numéro, la forme de base puis ses variantes.
  const formOrder = { base: 0, variant: 1, regional: 2, mega: 3, gmax: 4, costume: 5 };
  entries.sort((a, b) => a.dex - b.dex || formOrder[a.form] - formOrder[b.form]
    || (a.order ?? 0) - (b.order ?? 0) || a.key.localeCompare(b.key));
  for (const e of entries) e.zone = zoneOf(e);
  return Object.freeze(entries);
}

export const ENTRIES = buildEntries();
