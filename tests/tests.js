// Mini-runner de tests sans dépendance. Ouvrir /tests/ dans le navigateur.
import { ENTRIES, REGIONS, REGION_ORDER, spriteUrl } from '../js/data/pokedex.js';
import { SPECIES } from '../js/data/pokedex.generated.js';
import { entriesFor, progress, makeCollection, defaultName } from '../js/domain/collections.js';
import { createLocalAdapter } from '../js/storage/local.js';
import { createSupabaseAdapter, PAGE } from '../js/storage/supabase.js';
import { createAuth, parseAuthHash } from '../js/auth.js';
import { installPlatform } from '../js/ui/install-hint.js';

// Les tests de stockage travaillent sur leur propre clé : les vraies collections ne sont
// jamais lues ni modifiées, même si la page de test est rechargée en plein milieu.
const TEST_KEY = 'pogodex:test';
const REAL_KEY = 'pogodex:v1';
const realBefore = localStorage.getItem(REAL_KEY);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

test('Les 1025 espèces sont chargées, dont 960 sorties', () => {
  const base = ENTRIES.filter((e) => e.form === 'base');
  const released = base.filter((e) => e.released).length;
  assert(base.length === SPECIES.length && base.length === 1025 && released === 960, `${base.length} espèces, ${released} sorties`);
});

test('Les 9 régions sont présentes', () => {
  const gens = new Set(ENTRIES.map((e) => e.gen));
  assert(gens.size === 9, `générations : ${[...gens].join(',')}`);
});

test('Régions du jeu : Hisui (899-905 + formes de Hisui) et Inconnu (Meltan, Melmetal)', () => {
  const zones = new Set(ENTRIES.map((e) => e.zone));
  assert(zones.size === 11 && [...zones].every((z) => REGIONS[z] && REGION_ORDER.includes(z)), `zones : ${[...zones].join(',')}`);
  const base = (z) => ENTRIES.filter((e) => e.zone === z && e.form === 'base').map((e) => e.dex);
  assert(base(10).join() === '899,900,901,902,903,904,905', `Hisui : ${base(10)}`);
  assert(base(11).join() === '808,809', `Inconnu : ${base(11)}`);
  const hisuiForms = ENTRIES.filter((e) => e.form === 'regional' && e.region === 'Hisui');
  assert(hisuiForms.length > 0 && hisuiForms.every((e) => e.zone === 10), 'formes de Hisui hors de Hisui');
  assert(!base(8).some((d) => d >= 899) && !base(7).includes(808), 'Galar ou Alola gardent encore ces Pokémon');
  assert(ENTRIES.find((e) => e.key === '808').gen === 7, 'la génération ne doit pas changer');
});

test('Un Pokémon non sorti est présent mais marqué (Pêchaminus #1025)', () => {
  const e = ENTRIES.find((x) => x.key === '1025');
  assert(e && e.released === false, JSON.stringify(e));
});

test('Paldea : 120 espèces dont 78 sorties (GO Hub + Virovent et Virevorreur)', () => {
  const paldea = entriesFor(makeCollection({ type: 'normal' })).filter((e) => e.gen === 9);
  const released = paldea.filter((e) => e.released).length;
  assert(paldea.length === 120 && released === 78, `${paldea.length} / ${released}`);
});

test('Progression : les non sortis ne comptent pas', () => {
  const list = entriesFor(makeCollection({ type: 'normal' }));
  const p = progress(list, new Set(['1', '1025']));
  // 960 sortis moins Wushours et Shifours, sortis seulement en Dynamax
  assert(p.total === 958 && p.upcoming === 67 && p.owned === 1, JSON.stringify(p));
});

test('Formes régionales toutes sorties ; variante à venir seulement si la source le dit', () => {
  assert(ENTRIES.filter((e) => e.form === 'regional').every((e) => e.released), 'forme régionale non sortie');
  const upcoming = ENTRIES.filter((e) => e.form === 'variant' && !e.released).map((e) => e.key);
  const expected = ['666-fancy', '666-poke-ball', '800-ultra', '898-ice-rider', '898-normal', '898-shadow-rider', '493-normal', '555-zen', '648-pirouette'];
  assert(expected.every((k) => upcoming.includes(k)) && !upcoming.includes('479-fan') && !upcoming.includes('555-standard'), upcoming.join());
});

test('Images : toutes les entrées hors costumes viennent de GO Hub', () => {
  const notGoHub = ENTRIES.filter((e) => e.form !== 'costume' && !spriteUrl(e).startsWith('https://db.pokemongohub.net/images/'));
  assert(!notGoHub.length, notGoHub.slice(0, 10).map((e) => e.key).join());
  const url = (key, shiny) => spriteUrl(ENTRIES.find((e) => e.key === key), { shiny });
  assert(url('25') === 'https://db.pokemongohub.net/images/pokemon/25.webp', url('25'));
  assert(url('386') === 'https://db.pokemongohub.net/images/pokemon/386-normal.webp', url('386'));
  assert(url('52-galar', true) === 'https://db.pokemongohub.net/images/pokemon/shiny/52-galarian.webp', url('52-galar', true));
  assert(url('422-east') === 'https://db.pokemongohub.net/images/pokemon/422-east-sea.webp', url('422-east'));
});

test('Formes régionales : identifiant PokeAPI dédié (types) ; Méga et Gigamax : image GO Hub', () => {
  const regional = ENTRIES.filter((e) => e.form === 'regional');
  const megaGmax = ENTRIES.filter((e) => e.form === 'mega' || e.form === 'gmax');
  assert(regional.length > 50 && regional.every((e) => e.spriteId > 10000), 'sprite régional manquant');
  assert(megaGmax.every((e) => /^\d+-(mega|primal|gigantamax)/.test(e.goHub)), 'image GO Hub manquante');
  assert(spriteUrl(megaGmax[0], { shiny: true }).startsWith('https://db.pokemongohub.net/images/pokemon/shiny/'), 'URL chromatique');
});

test('Méga : 98 formes dont 34 pas encore sorties (Méga-Absol Z…)', () => {
  const megas = entriesFor(makeCollection({ type: 'mega' }));
  const absolZ = megas.find((e) => e.key === '359-mega-z');
  const p = progress(megas, new Set());
  assert(megas.length === 98 && p.total === 64 && p.upcoming === 34, `${megas.length} / ${p.total} / ${p.upcoming}`);
  assert(absolZ && absolZ.released === false, JSON.stringify(absolZ));
});

test('Gigamax : 33 formes dont 15 pas encore sorties (Évoli, Melmetal, Shifours ×2…), Pikachu Gigamax sorti', () => {
  const gmax = entriesFor(makeCollection({ type: 'gigamax' }));
  const upcoming = gmax.filter((e) => !e.released).map((e) => e.key);
  const pika = gmax.find((e) => e.key === '25-gmax');
  assert(pika && pika.released && pika.shiny && pika.name === 'Pikachu Gigamax' && gmax.indexOf(pika) === 4, 'Pikachu Gigamax absent ou mal placé');
  assert(gmax.length === 33 && upcoming.length === 15 && upcoming.includes('133-gmax') && upcoming.includes('809-gmax') && upcoming.includes('892-gmax-rapid-strike'),
    `${gmax.length} formes, à venir : ${upcoming.join()}`);
});

test('Méga et Gigamax historiques : clés inchangées (coches conservées)', async () => {
  const { keys } = await (await fetch('../data/legacy-form-keys.json')).json();
  const present = new Set(ENTRIES.map((e) => e.key));
  const lost = Object.values(keys).filter((k) => !present.has(k));
  assert(Object.keys(keys).length === 82 && !lost.length, `clés perdues : ${lost.join()}`);
});

test('Fusions : option Autres formes, Ultra-Necrozma et Sylveroy à venir', () => {
  const list = entriesFor(makeCollection({ type: 'normal', variants: true }));
  const of = (dex) => list.filter((e) => e.dex === dex).map((e) => `${e.key}${e.released ? '' : '*'}`).join();
  assert(of(646) === '646-normal,646-black,646-white', of(646));
  assert(of(800) === '800-normal,800-dawn-wings,800-dusk-mane,800-ultra*', of(800));
  assert(of(898) === '898-normal*,898-ice-rider*,898-shadow-rider*', of(898));
});

test('Variantes : une image par forme (GO Hub ou icône du jeu, sinon un seul sprite PokeAPI de base par espèce)', () => {
  const variants = ENTRIES.filter((e) => e.form === 'variant');
  const pokeapi = variants.filter((e) => !e.goHub && !e.goIcon);
  const bad = [...new Set(pokeapi.map((e) => e.dex))]
    .filter((dex) => pokeapi.filter((e) => e.dex === dex && e.spriteId === dex).length !== 1);
  const urls = new Set(variants.map((e) => spriteUrl(e)));
  assert(variants.length === 289 && !bad.length && urls.size === variants.length,
    `${variants.length} variantes, ${urls.size} images, espèces en défaut : ${bad.join()}`);
});

test('Autres formes GO Hub : Motisma 6 cases, Deoxys 4, Arceus 18 à venir, Météno 8 ; Mewtwo Armure écarté', () => {
  const list = entriesFor(makeCollection({ type: 'normal', variants: true }));
  const of = (dex) => list.filter((e) => e.dex === dex);
  assert(of(479).map((e) => e.variant).join() === 'Forme normale,Hélice,Froid,Chaleur,Tonte,Lavage', of(479).map((e) => e.variant).join());
  assert(of(386).length === 4 && of(386)[0].variant === 'Forme Normale', 'Deoxys');
  assert(of(493).length === 18 && of(493)[0].variant === 'Normal' && of(493).every((e) => !e.released), 'Arceus');
  assert(of(555).map((e) => e.key).join() === '555-standard,555-zen', 'Darumacho sans doublon');
  assert(of(150).map((e) => e.key).join() === '150', 'Mewtwo Armure est un costume');
  const minior = of(774);
  // Noyaux sortis d'après le joueur : rouge (Nord), jaune, vert, bleu (Sud).
  assert(minior.length === 8 && minior.filter((e) => e.released).map((e) => e.key).join() === '774-red,774-yellow,774-green,774-blue'
    && minior.every((e) => !e.shiny) && minior[0].exclusive.startsWith('Hémisphère Nord') && minior[4].exclusive.startsWith('Hémisphère Sud'), minior.map((e) => e.key + (e.released ? '+' : '')).join());
  assert(spriteUrl(of(479)[1]) === 'https://db.pokemongohub.net/images/pokemon/479-fan.webp', spriteUrl(of(479)[1]));
});

test("Aide à l'installation : iPhone, iPad, Android ; rien sur ordinateur ni dans l'app installée", () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15';
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36';
  const cases = [
    [{ ua: iphone }, 'ios'],
    [{ ua: iphone, standalone: true }, null],
    [{ ua: mac, platform: 'MacIntel', maxTouchPoints: 5 }, 'ios'], // iPad
    [{ ua: mac, platform: 'MacIntel', maxTouchPoints: 0 }, null],  // vrai Mac
    [{ ua: android }, 'android'],
    [{ ua: android, standalone: true }, null],
    [{ ua: android, platform: 'MacIntel', maxTouchPoints: 5 }, 'android'], // émulateur, tablette
  ];
  for (const [nav, want] of cases) assert(installPlatform(nav) === want, `${JSON.stringify(nav).slice(0, 80)} → ${installPlatform(nav)}`);
});

test('Chromatique : retire les sortis sans chromatique, garde les non sortis et le reste', () => {
  const normal = entriesFor(makeCollection({ name: 'n', type: 'normal' }));
  const shiny = entriesFor(makeCollection({ name: 's', type: 'normal', shiny: true }));
  const keys = new Set(shiny.map((e) => e.key));
  const removed = normal.filter((e) => !keys.has(e.key));
  assert(removed.length > 0 && removed.every((e) => e.shiny === false && e.released !== false),
    `${removed.length} retirés, dont ${removed.filter((e) => e.shiny !== false || e.released === false).map((e) => e.name).join(', ')}`);
  assert(shiny.every((e) => e.shiny !== false || e.released === false), 'un sorti sans chromatique est resté');
  assert(normal.some((e) => e.released === false) && shiny.filter((e) => e.released === false).length === normal.filter((e) => e.released === false).length,
    'les non sortis doivent rester affichés');
  const mega = entriesFor(makeCollection({ name: 'm', type: 'mega', shiny: true }));
  assert(mega.every((e) => e.shiny !== false || e.released === false), 'Méga chromatique sans chromatique');
});

test('Formes de combat marquées ; Mimiqui a ses 2 formes ; Météno : noyaux rouge, jaune, vert sortis', () => {
  const battle = ENTRIES.filter((e) => e.battle).map((e) => e.key).sort();
  const want = ['681-sword-form', '774-meteor', '778-busted', '845-gorging', '845-gulping', '877-hangry'];
  assert(battle.join() === want.join(), `combat : ${battle}`);
  const mimiqui = ENTRIES.filter((e) => e.dex === 778 && e.form === 'variant').map((e) => e.variant);
  assert(mimiqui.join() === 'Forme Déguisée,Forme Démasquée', `Mimiqui : ${mimiqui}`);
  const minior = Object.fromEntries(ENTRIES.filter((e) => e.dex === 774 && e.form === 'variant').map((e) => [e.key, e.released]));
  const out = Object.keys(minior).filter((k) => minior[k]).sort();
  assert(out.join() === '774-blue,774-green,774-red,774-yellow', `Météno sortis : ${out}`);
});

test('Dynamax : 8 espèces ajoutées, Salarsen en 2 formes, Sablette et Sablaireau d\'Alola avec l\'option régionale', () => {
  const keys = (opts) => entriesFor(makeCollection({ type: 'dynamax', ...opts })).map((e) => e.key);
  const plain = keys({});
  for (const k of ['415', '416', '467', '546', '547', '677', '678']) assert(plain.includes(k), `${k} absent`);
  assert(plain.includes('849-amped') && plain.includes('849-low-key') && !plain.includes('849'), 'Salarsen : ' + plain.filter((k) => k.startsWith('849')));
  assert(!plain.includes('27-alola'), 'formes régionales sans l\'option');
  const regional = keys({ regional: true });
  assert(regional.includes('27-alola') && regional.includes('28-alola'), 'Sablette/Sablaireau d\'Alola absents');
  assert(!keys({ type: 'normal' }).includes('849-amped'), 'forme Dynamax dans une collection Normal');
  assert(!plain.includes('131') && keys({ type: 'gigamax' }).includes('131-gmax'), 'Lokhlass : Gigamax oui, Dynamax non');
});

test('Wushours et Shifours : sortis en Dynamax (Shifours en 2 styles), pas encore sortis ailleurs', () => {
  const get = (opts) => entriesFor(makeCollection({ variants: true, ...opts }));
  const dyn = get({ type: 'dynamax' }).filter((e) => e.dex === 891 || e.dex === 892);
  assert(dyn.map((e) => `${e.key}:${e.released}`).join() === '891:true,892-single-strike:true,892-rapid-strike:true', dyn.map((e) => e.key).join());
  for (const type of ['normal', 'shadow', 'lucky']) {
    const other = get({ type }).filter((e) => e.dex === 891 || e.dex === 892);
    assert(other.every((e) => !e.released), `${type} : ${other.filter((e) => e.released).map((e) => e.key)}`);
  }
  const normal = get({ type: 'normal', variants: false });
  assert(normal.some((e) => e.key === '891') && normal.some((e) => e.key === '892'), 'toujours visibles en Normal');
  const shiny = entriesFor(makeCollection({ type: 'normal', shiny: true }));
  assert(shiny.some((e) => e.key === '891' && !e.released), 'Chromatique : Wushours doit rester affiché, grisé');
});

test('Charbi, Wagomine, Monthracite chromatiques ; Axoloto de Paldea Tenue des fêtes avec l\'icône du jeu', () => {
  const shiny = entriesFor(makeCollection({ type: 'normal', shiny: true })).map((e) => e.key);
  assert(['837', '838', '839'].every((k) => shiny.includes(k)), 'Charbi et évolutions absents');
  const axo = ENTRIES.find((e) => e.key === 'c-m-194-paldea-fetes');
  assert(spriteUrl(axo).endsWith('pm194.fPALDEA_WINTER_2026_01.icon.png'), spriteUrl(axo));
  assert(ENTRIES.some((e) => e.key === 'c-m-465-fetes' && e.form === 'costume'), 'Bouldeneu Tenue des fêtes absent');
});

test('Zarbi : 28 lettres, Spinda : 9 motifs, tous sortis et chromatiques, icônes du jeu GO Hub', () => {
  const list = entriesFor(makeCollection({ type: 'normal', variants: true }));
  const unown = list.filter((e) => e.dex === 201);
  const spinda = list.filter((e) => e.dex === 327);
  assert(unown.length === 28 && unown[0].key === '201-a' && unown[27].variant === "Point d'interrogation", unown.map((e) => e.key).join());
  assert(spinda.length === 9 && spinda.map((e) => e.variant).join() === [...Array(9)].map((_, i) => `Motif ${i + 1}`).join(), spinda.map((e) => e.variant).join());
  assert([...unown, ...spinda].every((e) => e.released && e.shiny), 'sortie ou chromatique');
  assert(spriteUrl(unown[0], { shiny: true }) === 'https://db.pokemongohub.net/images/ingame/normal/pm201.fUNOWN_A.s.icon.png', spriteUrl(unown[0], { shiny: true }));
  assert(spriteUrl(spinda[8]) === 'https://db.pokemongohub.net/images/ingame/normal/pm327.f08.icon.png', spriteUrl(spinda[8]));
});

test("Goupix d'Alola : type Glace, rangé en Alola", () => {
  const e = ENTRIES.find((x) => x.key === '37-alola');
  assert(e && e.types.join() === 'ice' && e.gen === 7 && e.region === 'Alola', JSON.stringify(e));
});

test('Formes régionales exclues par défaut, incluses sur option', () => {
  const without = entriesFor(makeCollection({ type: 'normal' })).map((e) => e.key);
  const withReg = entriesFor(makeCollection({ type: 'normal', regional: true })).map((e) => e.key);
  assert(!without.includes('37-alola') && withReg.includes('37-alola'), 'option sans effet');
  assert(withReg.length - without.length > 50, `${withReg.length - without.length} formes ajoutées`);
});

test('Le type « Formes régionales » n’existe plus (c’est une option)', () => {
  let refused = false;
  try { makeCollection({ type: 'regional' }); } catch { refused = true; }
  assert(refused, 'type encore accepté');
});

test("L'option régionale est ignorée pour Méga", () => {
  assert(makeCollection({ type: 'mega', regional: true }).regional === false, 'option conservée');
});

test('Anciennes collections sans champ regional : pas de forme régionale', () => {
  const legacy = { id: 'x', name: 'Vieille', type: 'normal', shiny: false, hundo: false };
  assert(!entriesFor(legacy).some((e) => e.form === 'regional'), 'forme régionale présente');
});

test('Exclusivités régionales : M. Mime en Europe, Pikachu non', () => {
  const mime = ENTRIES.find((e) => e.key === '122');
  const pika = ENTRIES.find((e) => e.key === '25');
  assert(mime.exclusive === 'Europe' && !pika.exclusive, `${mime.exclusive} / ${pika.exclusive}`);
});

test('Option Exclusivités + Autres formes : 46 espèces + 50 formes + 3 Tauros de Paldea, toutes sorties', () => {
  const all = entriesFor(makeCollection({ type: 'normal', exclusives: true, variants: true }));
  const list = all.filter((e) => e.released);
  const count = (f) => list.filter((e) => e.form === f).length;
  const upcoming = all.filter((e) => !e.released).map((e) => e.key).join();
  assert(upcoming === '', `exclusivités à venir : ${upcoming}`);
  assert(list.every((e) => e.exclusive), 'entrée non exclusive');
  assert(count('base') === 46 && count('variant') === 50 && count('regional') === 3,
    `base ${count('base')}, variantes ${count('variant')}, régionales ${count('regional')}`);
});

test('Canarticho de Galar n’hérite pas de l’exclusivité de Canarticho', () => {
  const galar = ENTRIES.find((e) => e.key === '83-galar');
  assert(galar && !galar.exclusive, JSON.stringify(galar?.exclusive));
});

test('Variantes : une case par espèce par défaut, une par forme avec l’option', () => {
  const classic = entriesFor(makeCollection({ type: 'normal' }));
  const perForm = entriesFor(makeCollection({ type: 'normal', variants: true }));
  const sancoki = (list) => list.filter((e) => e.dex === 422).map((e) => e.key).join();
  assert(sancoki(classic) === '422', sancoki(classic));
  assert(sancoki(perForm) === '422-west,422-east', sancoki(perForm));
  // 74 espèces (11 à formes régionales, 3 à fusions, 59 d'après GO Hub, Mimiqui) remplacées par leurs 289 formes
  assert(perForm.length === classic.length + 289 - 74, `${classic.length} -> ${perForm.length}`);
});

test('Obscurs : liste margxt + ajouts du joueur (473 espèces), sans Pikachu ni Évoli, avec Darkrai', () => {
  const keys = new Set(entriesFor(makeCollection({ type: 'shadow' })).map((e) => e.key));
  assert(keys.size === 473, `${keys.size} obscurs`);
  const missing = ['1', '163', '349', '350', '487', '644', '674', '675', '865', '904', '491', '577', '581', '979', '903'].filter((k) => !keys.has(k));
  const extra = ['25', '133', '21', '151'].filter((k) => keys.has(k));
  assert(!missing.length && !extra.length, `manquants ${missing} / en trop ${extra}`);
});

test('Obscurs : formes régionales (Rattata d\'Alola…) et formes (Giratina Alternative) avec les options', () => {
  const regional = entriesFor(makeCollection({ type: 'shadow', regional: true })).filter((e) => e.form === 'regional').map((e) => e.key);
  assert(regional.length === 24 && regional.includes('19-alola') && regional.includes('27-alola') && regional.includes('215-hisui')
    && !regional.includes('52-alola') && regional.includes('83-galar') && !regional.includes('144-galar'), `régionales : ${regional}`);
  const c = makeCollection({ type: 'shadow', variants: true });
  const forms = entriesFor(c).filter((e) => e.dex === 487 || e.dex === 642 || e.dex === 555).map((e) => e.key);
  assert(c.variants === true && forms.join() === '487-altered,555-standard,642-incarnate', `formes : ${forms}`);
  const purified = entriesFor(makeCollection({ type: 'shadow', purified: true, regional: true, variants: true }));
  assert(purified.some((e) => e.key === '19-alola') && purified.some((e) => e.key === '487-altered'), 'purifiés sans les formes');
});

test('Exclusivités : seules les formes régionales comptent (Couafarel Cœur exclu, Reine inclus)', () => {
  const keys = new Set(entriesFor(makeCollection({ type: 'normal', exclusives: true, variants: true })).map((e) => e.key));
  assert(keys.has('676-la-reine') && !keys.has('676-heart') && !keys.has('676'), [...keys].filter((k) => k.startsWith('676')).join());
  assert(keys.has('741-pau') && keys.has('666-polar') && !keys.has('669-white'), 'formes manquantes');
});

test('Option Exclusivités sans « Autres formes » : 58 espèces + 3 Tauros', () => {
  const list = entriesFor(makeCollection({ type: 'normal', exclusives: true })).filter((e) => e.released);
  assert(list.length === 61 && list.every((e) => e.exclusive), `${list.length} entrées sorties`);
});

test('Option Exclusivités combinée au type, ignorée pour Méga', () => {
  const lucky = entriesFor(makeCollection({ type: 'lucky', exclusives: true })).filter((e) => e.released);
  // Aucune exclusivité n'est obscure dans les données (la Team GO Rocket ne les propose pas).
  const shadow = entriesFor(makeCollection({ type: 'shadow', exclusives: true }));
  const mega = makeCollection({ type: 'mega', exclusives: true });
  assert(lucky.length === 61 && lucky.every((e) => e.exclusive && !e.mythical), `${lucky.length} chanceux exclusifs`);
  assert(shadow.every((e) => e.exclusive && e.shadow), 'obscur non exclusif');
  assert(mega.exclusives === false && progress(entriesFor(mega), new Set()).total === 64, 'option acceptée pour Méga');
});

test('Clés uniques', () => {
  const keys = new Set(ENTRIES.map((e) => e.key));
  assert(keys.size === ENTRIES.length, 'clés en double');
});

test('Dracaufeu a deux Méga distinctes', () => {
  const megas = ENTRIES.filter((e) => e.dex === 6 && e.form === 'mega').map((e) => e.key);
  assert(megas.join() === '6-mega,6-mega-2', megas.join());
});

test('Collection Obscur exclut Métamorph et Mew', () => {
  const keys = entriesFor(makeCollection({ type: 'shadow' })).map((e) => e.key);
  assert(!keys.includes('132') && !keys.includes('151'), 'Métamorph ou Mew présent');
});

test('Collection Chanceux exclut les fabuleux', () => {
  const keys = entriesFor(makeCollection({ type: 'lucky' })).map((e) => e.key);
  assert(!keys.includes('151'), 'Mew présent');
});

test('Progression', () => {
  const p = progress([{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }], new Set(['a', 'c']));
  assert(p.owned === 2 && p.total === 4 && p.percent === 50, JSON.stringify(p));
});

test('Nom par défaut', () => {
  assert(defaultName({ type: 'shadow', shiny: true }) === 'Obscur chromatique', 'nom inattendu');
});

test('Purifiés : option du type Obscur uniquement, mêmes Pokémon qu’Obscur', () => {
  const shadow = entriesFor(makeCollection({ type: 'shadow' })).map((e) => e.key).join();
  const purified = makeCollection({ type: 'shadow', purified: true });
  let typeRefused = false;
  try { makeCollection({ type: 'purified' }); } catch { typeRefused = true; }
  assert(purified.purified && entriesFor(purified).map((e) => e.key).join() === shadow, 'contenu différent');
  assert(makeCollection({ type: 'normal', purified: true }).purified === false, 'option acceptée hors Obscur');
  assert(typeRefused && defaultName({ type: 'shadow', purified: true }) === 'Purifié', 'type ou nom inattendu');
});

test('Type inconnu refusé', () => {
  let threw = false;
  try { makeCollection({ type: 'xyz' }); } catch { threw = true; }
  assert(threw, 'aucune erreur levée');
});

test('Stockage local : aller-retour complet', async () => {
  const backup = localStorage.getItem(TEST_KEY);
  try {
    localStorage.removeItem(TEST_KEY);
    const store = createLocalAdapter({ key: TEST_KEY });
    const col = await store.saveCollection(makeCollection({ type: 'normal', name: 'Test' }));
    await store.setCaught(col.id, '25', true);
    await store.setCaught(col.id, '1', true);
    await store.setCaught(col.id, '1', false);
    const caught = await store.getCaught(col.id);
    assert(caught.has('25') && !caught.has('1'), [...caught].join());
    const dump = await store.exportAll();
    await store.deleteCollection(col.id);
    assert((await store.listCollections()).length === 0, 'suppression ratée');
    await store.importAll(dump);
    assert((await store.getCaught(col.id)).has('25'), 'import raté');
  } finally {
    backup === null ? localStorage.removeItem(TEST_KEY) : localStorage.setItem(TEST_KEY, backup);
  }
});

/** Exécute fn avec une base locale vide, puis restaure la vraie base. */
async function withEmptyDb(fn) {
  const backup = localStorage.getItem(TEST_KEY);
  try {
    localStorage.removeItem(TEST_KEY);
    await fn(createLocalAdapter({ key: TEST_KEY }));
  } finally {
    backup === null ? localStorage.removeItem(TEST_KEY) : localStorage.setItem(TEST_KEY, backup);
  }
}
const names = async (store) => (await store.listCollections()).map((c) => c.name).join(',');

test('Ordre : les nouvelles collections vont en bas', () => withEmptyDb(async (store) => {
  for (const n of ['A', 'B', 'C']) await store.saveCollection(makeCollection({ type: 'normal', name: n }));
  assert(await names(store) === 'A,B,C', await names(store));
}));

test('Ordre : réorganiser puis relire', () => withEmptyDb(async (store) => {
  const cols = [];
  for (const n of ['A', 'B', 'C']) cols.push(await store.saveCollection(makeCollection({ type: 'normal', name: n })));
  await store.reorderCollections([cols[2].id, cols[0].id, cols[1].id]);
  assert(await names(store) === 'C,A,B', await names(store));
  await store.saveCollection({ ...cols[0], regional: true }); // modifier ne change pas la place
  assert(await names(store) === 'C,A,B', 'ordre perdu après modification');
}));

test('Ordre : anciennes collections sans position restent devant une nouvelle', () => withEmptyDb(async (store) => {
  localStorage.setItem(TEST_KEY, JSON.stringify({ version: 1, caught: {}, collections: {
    x: { id: 'x', name: 'Vieille1', type: 'normal', createdAt: '2026-01-01T00:00:00Z' },
    y: { id: 'y', name: 'Vieille2', type: 'normal', createdAt: '2026-01-02T00:00:00Z' },
  } }));
  await store.saveCollection(makeCollection({ type: 'normal', name: 'Neuve' }));
  assert(await names(store) === 'Vieille1,Vieille2,Neuve', await names(store));
}));

test('Ordre : identifiant inconnu refusé sans rien casser', () => withEmptyDb(async (store) => {
  const a = await store.saveCollection(makeCollection({ type: 'normal', name: 'A' }));
  let threw = false;
  try { await store.reorderCollections([a.id, 'fantome']); } catch (e) { threw = e.name === 'StorageError'; }
  assert(threw && await names(store) === 'A', 'erreur non levée ou base modifiée');
}));

test('Renommer : crayon, Échap annule, nom vide refusé, nouveau nom enregistré', () => withEmptyDb(async (store) => {
  const { renderCollection } = await import('../js/ui/collection.js');
  const pageTitle = document.title;
  const c = makeCollection({ name: 'Ancien nom', type: 'normal' });
  await store.saveCollection(c);
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box); // un formulaire hors de la page n'est jamais envoyé
  try {
    await renderCollection(box, { store, id: c.id, onDelete() {} });
    const form = box.querySelector('[data-ref="rename-form"]');
    const input = form.elements.name;
    box.querySelector('[data-action="rename"]').click();
    assert(!form.hidden && input.value === 'Ancien nom', 'le champ ne s\'ouvre pas avec le nom actuel');
    input.value = 'Brouillon';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    assert(form.hidden && box.querySelector('h1').textContent === 'Ancien nom', 'Échap n\'annule pas');
    box.querySelector('[data-action="rename"]').click();
    input.value = '   ';
    form.requestSubmit();
    await new Promise((r) => setTimeout(r, 0));
    assert((await store.getCollection(c.id)).name === 'Ancien nom' && !form.hidden, 'nom vide accepté');
    input.value = '  Mes shiny  ';
    form.requestSubmit();
    await new Promise((r) => setTimeout(r, 50));
    assert((await store.getCollection(c.id)).name === 'Mes shiny' && box.querySelector('h1').textContent === 'Mes shiny' && form.hidden,
      `enregistré : ${(await store.getCollection(c.id)).name}`);
  } finally {
    box.remove();
    document.title = pageTitle;
    localStorage.removeItem(`pogodex:view:${c.id}`);
  }
}));

test('Stockage local : ancienne collection de type Exclusivités convertie en option', async () => {
  await withEmptyDb(async () => {
    localStorage.setItem(TEST_KEY, JSON.stringify({ version: 1, caught: { x: ['741-pau'] },
      collections: { x: { id: 'x', name: 'Exclus', type: 'exclusive', shiny: false, hundo: false, createdAt: '2026-12-19T00:00:00Z' } } }));
    const store = createLocalAdapter({ key: TEST_KEY });
    const [c] = await store.listCollections();
    assert(c.type === 'normal' && c.exclusives && c.variants, JSON.stringify(c));
    assert((await store.getCaught('x')).has('741-pau'), 'coche perdue');
  });
});

test('Stockage local : ancienne collection de type Régional convertie en option', async () => {
  await withEmptyDb(async () => {
    localStorage.setItem(TEST_KEY, JSON.stringify({ version: 1, caught: { r: ['37-alola'] },
      collections: { r: { id: 'r', name: 'Régionales', type: 'regional', shiny: false, hundo: false, createdAt: '2026-12-19T00:00:00Z' } } }));
    const store = createLocalAdapter({ key: TEST_KEY });
    const [c] = await store.listCollections();
    const list = entriesFor(c);
    assert(c.type === 'normal' && c.regional === true, JSON.stringify(c));
    assert(list.some((e) => e.key === '37-alola') && (await store.getCaught('r')).has('37-alola'), 'forme ou coche perdue');
  });
});

test('Options « uniquement » : formes régionales, autres formes, ou les deux côte à côte', () => {
  const count = (form) => ENTRIES.filter((e) => e.form === form).length;
  const regional = entriesFor(makeCollection({ type: 'normal', regionalOnly: true }));
  const variants = entriesFor(makeCollection({ type: 'normal', variantsOnly: true }));
  const both = entriesFor(makeCollection({ type: 'normal', regionalOnly: true, variantsOnly: true }));
  assert(regional.length === count('regional') && regional.every((e) => e.form === 'regional'), `${regional.length} régionales`);
  assert(variants.length === count('variant') && variants.length === 289 && variants.every((e) => e.form === 'variant'), `${variants.length} formes`);
  assert(both.length === regional.length + variants.length, `${both.length} en tout`);
  const tauros = entriesFor(makeCollection({ type: 'normal', regionalOnly: true, exclusives: true }));
  assert(tauros.length === 3 && tauros.every((e) => e.dex === 128), tauros.map((e) => e.key).join());
  const c = makeCollection({ type: 'normal', regionalOnly: true, variantsOnly: true });
  assert(c.regional && c.variants, '« uniquement » doit cocher la case de base');
  assert(!makeCollection({ type: 'mega', regionalOnly: true }).regionalOnly, 'accepté pour Méga');
  assert(defaultName({ type: 'normal', regionalOnly: true, regional: true }) === 'Formes régionales'
    && defaultName({ type: 'shadow', regionalOnly: true, regional: true }) === 'Formes régionales (Obscur)'
    && defaultName({ type: 'normal', regionalOnly: true, variantsOnly: true }) === 'Formes régionales et autres formes',
    defaultName({ type: 'normal', regionalOnly: true, variantsOnly: true }));
});

test('Costumes : 310 images GO Hub vérifiées, les autres gardent godex ou margxt', () => {
  const costumes = ENTRIES.filter((e) => e.form === 'costume');
  const gohub = costumes.filter((e) => spriteUrl(e).startsWith('https://db.pokemongohub.net/'));
  assert(gohub.length === 310, `${gohub.length} costumes GO Hub`);
  const key = (k) => costumes.find((e) => e.key === k);
  assert(spriteUrl(key('c-0150_armored')) === 'https://db.pokemongohub.net/images/pokemon/150-armored.webp', 'Mewtwo Armure');
  const clone = key('c-0006_clone');
  assert(!clone.shiny && spriteUrl(clone, { shiny: true }) === 'https://db.pokemongohub.net/images/ingame/normal/pm6.fCOPY_2019.icon.png', 'Clone Dracaufeu : image normale en chromatique');
  assert(spriteUrl(key('c-0710a_spooky_small')).startsWith('https://godex.site/'), 'Pitrouille : absent de GO Hub');
});

test('Costume : 333 costumes (329 godex + 4 margxt, sans doublon), une case chacun, absents des autres collections', () => {
  const col = makeCollection({ type: 'costume', regional: true, variants: true, exclusives: true });
  const list = entriesFor(col);
  const keys = new Set(list.map((e) => e.key));
  assert(list.length === 333 && keys.size === 333 && !keys.has('c-m-25-cosmog') && list.every((e) => e.form === 'costume' && (e.godex || e.imageUrl) && e.variant), `${list.length} costumes`);
  assert(!col.regional && !col.variants && !col.exclusives, 'options sans objet acceptées');
  const normal = entriesFor(makeCollection({ type: 'normal', regional: true, variants: true }));
  assert(!normal.some((e) => e.form === 'costume'), 'costume dans Normal');
  const ash = list.find((e) => e.key === 'c-0025_ash-male');
  assert(ash.name === 'Pikachu' && ash.variant === 'Sacha'
    && spriteUrl(ash) === 'https://db.pokemongohub.net/images/ingame/normal/pm25.cONE_YEAR_ANNIVERSARY.icon.png'
    && spriteUrl(ash, { shiny: true }) === 'https://db.pokemongohub.net/images/ingame/normal/pm25.cONE_YEAR_ANNIVERSARY.s.icon.png', JSON.stringify(ash));
  const ponyta = list.find((e) => e.key === 'c-0077_meloetta');
  assert(ponyta.region === 'Galar' && ponyta.gen === 8 && ponyta.variant === 'Meloetta', 'Ponyta de Galar');
  const wooper = list.find((e) => e.key === 'c-m-194-paldea-fetes');
  assert(wooper.region === 'Paldea' && wooper.gen === 9
    && spriteUrl(wooper, { shiny: true }) === 'https://db.pokemongohub.net/images/ingame/normal/pm194.fPALDEA_WINTER_2026_01.s.icon.png', JSON.stringify(wooper));
});

test('Costume : tenues rangées par ordre alphabétique dans chaque espèce, accents ignorés', () => {
  const list = entriesFor(makeCollection({ type: 'costume' }));
  const flat = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const wrong = list.filter((e, i) => i > 0 && list[i - 1].dex === e.dex && flat(list[i - 1].variant) > flat(e.variant));
  assert(wrong.length === 0, 'mal rangés : ' + wrong.map((e) => `${e.dex} ${e.variant}`).join(', '));
  assert(list.every((e, i) => i === 0 || list[i - 1].dex <= e.dex), 'espèces dans l\'ordre du Pokédex');
  const pika = list.filter((e) => e.dex === 25).map((e) => e.variant);
  assert(pika[0] === 'Agrumes bleus' && pika.indexOf('Écharpe') < pika.indexOf('Ethan') && pika.at(-1) === 'WCS26', pika.slice(0, 3).join());
});

test('Stockage local : ancienne collection Purifié convertie en Obscur + Purifiés', async () => {
  await withEmptyDb(async () => {
    localStorage.setItem(TEST_KEY, JSON.stringify({ version: 1, caught: { p: ['1'] },
      collections: { p: { id: 'p', name: 'Purifiés', type: 'purified', shiny: false, hundo: false, createdAt: '2026-12-19T00:00:00Z' } } }));
    const store = createLocalAdapter({ key: TEST_KEY });
    const [c] = await store.listCollections();
    assert(c.type === 'shadow' && c.purified === true && (await store.getCaught('p')).has('1'), JSON.stringify(c));
  });
});

test('Stockage local : JSON corrompu ne fait pas planter', async () => {
  const backup = localStorage.getItem(TEST_KEY);
  try {
    localStorage.setItem(TEST_KEY, '{pas du json');
    const list = await createLocalAdapter({ key: TEST_KEY }).listCollections();
    assert(Array.isArray(list) && list.length === 0, 'liste inattendue');
  } finally {
    backup === null ? localStorage.removeItem(TEST_KEY) : localStorage.setItem(TEST_KEY, backup);
    Object.keys(localStorage).filter((k) => k.startsWith(`${TEST_KEY}:corrupt:`)).forEach((k) => localStorage.removeItem(k));
  }
});

test('Import refuse un fichier étranger', async () => {
  let threw = false;
  try { await createLocalAdapter({ key: TEST_KEY }).importAll({ foo: 1 }); } catch (e) { threw = e.name === 'StorageError'; }
  assert(threw, 'pas de StorageError');
});

// ---------- Supabase, avec un faux serveur : aucune requête ne sort du navigateur ----------
/** Faux fetch : `reply(url, init)` renvoie [status, corps] ; les appels sont notés. */
function fakeFetch(reply) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body) });
    const [status, body] = await reply(url, init);
    const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
    return { ok: status < 400, status, text: async () => text, json: async () => JSON.parse(text) };
  };
  return Object.assign(fn, { calls });
}
const fakeStore = (url, reply) => {
  const f = fakeFetch(reply);
  return { f, store: createSupabaseAdapter({ url, key: 'sb_publishable_test', getAccessToken: async () => 'jeton', fetch: f }) };
};
/** Stockage en mémoire pour la session : le vrai localStorage n'est pas touché. */
const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('Connexion : lecture du retour du lien magique', () => {
  const ok = parseAuthHash('#access_token=a.b.c&expires_in=3600&refresh_token=r1&token_type=bearer&type=magiclink');
  assert(ok?.session?.access_token === 'a.b.c' && ok.session.refresh_token === 'r1' && ok.session.expires_at > Date.now() / 1000, JSON.stringify(ok));
  const expired = parseAuthHash('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  assert(/expiré/.test(expired?.error), JSON.stringify(expired));
  assert(parseAuthHash('#/c/abc') === null && parseAuthHash('') === null, 'une route normale est prise pour un retour de connexion');
});

test('Connexion : jeton expiré renouvelé une seule fois, même avec 3 requêtes en parallèle', async () => {
  const storage = memoryStorage();
  const f = fakeFetch(async () => [200, { access_token: 'neuf', refresh_token: 'r2', expires_in: 3600 }]);
  const auth = createAuth({ url: 'https://x.supabase.co', key: 'k', fetch: f, storage });
  auth.setSession({ access_token: 'vieux', refresh_token: 'r1', expires_at: Math.floor(Date.now() / 1000) - 5 });
  const tokens = await Promise.all([auth.getAccessToken(), auth.getAccessToken(), auth.getAccessToken()]);
  assert(tokens.every((t) => t === 'neuf') && f.calls.length === 1, `${tokens} / ${f.calls.length} appels`);
  assert(f.calls[0].url.endsWith('/auth/v1/token?grant_type=refresh_token') && f.calls[0].body.refresh_token === 'r1', f.calls[0].url);
  assert(JSON.parse(storage.getItem('pogodex:session')).refresh_token === 'r2', 'nouveau jeton de rafraîchissement non gardé');
});

test('Connexion : jeton de rafraîchissement refusé → déconnecté proprement', async () => {
  const storage = memoryStorage();
  const auth = createAuth({ url: 'https://x', key: 'k', storage, fetch: fakeFetch(async () => [400, { error: 'invalid_grant' }]) });
  auth.setSession({ access_token: 'vieux', refresh_token: 'r1', expires_at: 0 });
  assert(await auth.getAccessToken() === null && !auth.signedIn, 'la session invalide est restée');
});

test('Connexion Google : adresse de départ, erreur au retour, fournisseurs activés', async () => {
  const f = fakeFetch(async () => [200, { external: { google: true, email: true, github: false } }]);
  const auth = createAuth({ url: 'https://x.supabase.co', key: 'k', fetch: f, storage: memoryStorage() });
  const u = new URL(auth.oauthUrl('google', 'http://127.0.0.1:8765/'));
  assert(u.pathname === '/auth/v1/authorize' && u.searchParams.get('provider') === 'google'
    && u.searchParams.get('redirect_to') === 'http://127.0.0.1:8765/', u.href);
  const p = await auth.providers();
  assert(p.google === true && f.calls[0].url === 'https://x.supabase.co/auth/v1/settings', JSON.stringify(p));
  const refused = parseAuthHash('?error=access_denied&error_description=Unverified+email');
  assert(/Connexion impossible/.test(refused?.error), JSON.stringify(refused));
  const down = createAuth({ url: 'https://x', key: 'k', storage: memoryStorage(), fetch: async () => { throw new TypeError('hors ligne'); } });
  assert(JSON.stringify(await down.providers()) === '{}', 'hors ligne : pas de bouton Google, pas de plantage');
});

test('Mot de passe : connexion, erreurs claires, lien « oublié » reconnu', async () => {
  const storage = memoryStorage();
  const ok = fakeFetch(async () => [200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 }]);
  const auth = createAuth({ url: 'https://x', key: 'k', fetch: ok, storage });
  await auth.signInWithPassword('moi@exemple.fr', 'secret123');
  assert(auth.signedIn && ok.calls[0].url === 'https://x/auth/v1/token?grant_type=password'
    && ok.calls[0].body.password === 'secret123', JSON.stringify(ok.calls[0]));
  const bad = createAuth({ url: 'https://x', key: 'k', storage: memoryStorage(),
    fetch: fakeFetch(async () => [400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }]) });
  let err;
  try { await bad.signInWithPassword('moi@exemple.fr', 'faux'); } catch (e) { err = e; }
  assert(err?.name === 'StorageError' && /incorrect/.test(err.message) && !bad.signedIn, String(err));
  const back = parseAuthHash('#access_token=a&refresh_token=r&expires_in=3600&type=recovery');
  assert(back.type === 'recovery' && back.session.access_token === 'a', JSON.stringify(back));
});

test('Supprimer mon compte : appel RPC avec le jeton, session oubliée ; échec : rien n\'est oublié', async () => {
  const later = Math.floor(Date.now() / 1000) + 3600;
  const storage = memoryStorage();
  const f = fakeFetch(async () => [204]);
  const auth = createAuth({ url: 'https://x.supabase.co', key: 'k', fetch: f, storage });
  auth.setSession({ access_token: 'jeton', refresh_token: 'r', expires_at: later });
  await auth.deleteAccount();
  const c = f.calls[0];
  assert(c.url === 'https://x.supabase.co/rest/v1/rpc/delete_my_account' && c.method === 'POST'
    && c.headers.Authorization === 'Bearer jeton' && c.headers.apikey === 'k', JSON.stringify(c));
  assert(!auth.signedIn && storage.getItem('pogodex:session') === null, 'session encore là après suppression');

  const kept = memoryStorage();
  const failing = createAuth({ url: 'https://x', key: 'k', storage: kept, fetch: fakeFetch(async () => [500, { message: 'boom' }]) });
  failing.setSession({ access_token: 'jeton', refresh_token: 'r', expires_at: later });
  let err;
  try { await failing.deleteAccount(); } catch (e) { err = e; }
  assert(err?.name === 'StorageError' && failing.signedIn, `${err} / connecté : ${failing.signedIn}`);
});

test('Page Données personnelles : en ligne et hors ligne, sans données du joueur', async () => {
  const { renderPrivacy } = await import('../js/ui/privacy.js');
  const box = document.createElement('div');
  renderPrivacy(box, { remote: true });
  const online = box.textContent;
  assert(/Supabase/.test(online) && /Irlande/.test(online) && /Supprimer mon compte/.test(online) && /Exporter/.test(online), 'texte en ligne incomplet');
  renderPrivacy(box, { remote: false });
  assert(/dans ce navigateur/.test(box.textContent) && !/Supprimer mon compte/.test(box.textContent), 'texte hors ligne incorrect');
});

test('Mot de passe : définition (PUT /user avec le jeton), trop court refusé sans appel', async () => {
  const storage = memoryStorage();
  const f = fakeFetch(async () => [200, { id: 'u' }]);
  const auth = createAuth({ url: 'https://x', key: 'k', fetch: f, storage });
  auth.setSession({ access_token: 'jeton', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600 });
  let err;
  try { await auth.updatePassword('court'); } catch (e) { err = e; }
  assert(/au moins 8/.test(err?.message) && f.calls.length === 0, `${err} / ${f.calls.length} appels`);
  await auth.updatePassword('assez-long-1');
  const c = f.calls[0];
  assert(c.method === 'PUT' && c.url === 'https://x/auth/v1/user' && c.headers.Authorization === 'Bearer jeton'
    && c.body.password === 'assez-long-1', JSON.stringify(c));
  const weak = createAuth({ url: 'https://x', key: 'k', storage, fetch: fakeFetch(async () => [422, { error_code: 'weak_password' }]) });
  try { await weak.updatePassword('motdepasse'); err = null; } catch (e) { err = e; }
  assert(/trop faible/.test(err?.message), String(err));
  const reset = fakeFetch(async () => [200, {}]);
  await createAuth({ url: 'https://x', key: 'k', fetch: reset, storage: memoryStorage() }).sendPasswordReset('moi@exemple.fr', 'https://site/');
  assert(reset.calls[0].url === 'https://x/auth/v1/recover?redirect_to=https%3A%2F%2Fsite%2F', reset.calls[0].url);
});

test('Supabase : plus de 1000 cases cochées sont toutes lues (pages successives)', async () => {
  const keys = Array.from({ length: PAGE + 5 }, (_, i) => ({ entry_key: `k${i}` }));
  const { f, store } = fakeStore('https://x', async (url) => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    return [200, keys.slice(offset, offset + PAGE)];
  });
  const set = await store.getCaught('c1');
  assert(set.size === PAGE + 5 && f.calls.length === 3, `${set.size} cases en ${f.calls.length} requêtes`);
  assert(f.calls[0].headers.apikey === 'sb_publishable_test' && f.calls[0].headers.Authorization === 'Bearer jeton', 'en-têtes');
});

test('Supabase : cocher une case (réponse vide 201) ne plante pas', async () => {
  const { f, store } = fakeStore('https://x', async () => [201, undefined]);
  await store.setCaught('c1', '25', true);
  assert(f.calls[0].method === 'POST' && f.calls[0].body.entry_key === '25', JSON.stringify(f.calls[0]));
});

test('Supabase : session expirée → erreur qui ramène à la connexion', async () => {
  const { store } = fakeStore('https://x', async () => [401, { message: 'JWT expired' }]);
  let err;
  try { await store.listCollections(); } catch (e) { err = e; }
  assert(err?.authRequired && err.name === 'StorageError', String(err));
});

test('Supabase : import en une seule transaction, anciens identifiants convertis en UUID', async () => {
  const { f, store } = fakeStore('https://x', async () => [204, undefined]);
  await store.importAll({ app: 'pogo-dex', version: 1,
    collections: {
      'ancien-id': { id: 'ancien-id', name: 'Pokédex', type: 'normal', shiny: false, order: 1, createdAt: '2026-01-01T00:00:00Z' },
      '0b7c8f4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f': { id: '0b7c8f4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f', name: 'Obscurs', type: 'purified', order: 0, createdAt: '2026-01-02T00:00:00Z' },
    },
    caught: { 'ancien-id': ['1', '4', '4'], '0b7c8f4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f': ['150'] },
  });
  assert(f.calls.length === 1 && f.calls[0].url === 'https://x/rest/v1/rpc/replace_all', f.calls.map((c) => c.url).join());
  const { collections, caught } = f.calls[0].body.payload;
  const [first, second] = collections;
  assert(first.name === 'Obscurs' && first.position === 0 && first.type === 'shadow' && first.purified === true, JSON.stringify(first));
  assert(/^[0-9a-f-]{36}$/.test(second.id) && second.id !== 'ancien-id' && second.regional_only === false, JSON.stringify(second));
  assert(caught.length === 3 && caught.filter((k) => k.collection_id === second.id).length === 2, JSON.stringify(caught));
});

test('Supabase : export au même format que le stockage local', async () => {
  const { store } = fakeStore('https://x', async (url) => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    if (offset > 0) return [200, []];
    return url.includes('/collections?')
      ? [200, [{ id: 'c1', name: 'Méga', type: 'mega', shiny: false, position: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }]]
      : [200, [{ collection_id: 'c1', entry_key: '6-mega' }]];
  });
  const data = await store.exportAll();
  assert(data.app === 'pogo-dex' && data.version === 1 && data.collections.c1.name === 'Méga' && data.caught.c1[0] === '6-mega', JSON.stringify(data));
});

test('Garde-fou : les vraies collections ne sont pas touchées par les tests', () => {
  assert(localStorage.getItem(REAL_KEY) === realBefore, 'la clé pogodex:v1 a changé pendant les tests');
});

const ul = document.getElementById('results');
let passed = 0;
localStorage.removeItem(TEST_KEY);
for (const t of tests) {
  const li = document.createElement('li');
  try {
    await t.fn();
    passed++;
    li.className = 'ok';
    li.textContent = `✓ ${t.name}`;
  } catch (err) {
    li.className = 'ko';
    li.textContent = `✗ ${t.name} : ${err.message}`;
  }
  ul.append(li);
}
localStorage.removeItem(TEST_KEY);
document.getElementById('summary').textContent = `${passed}/${tests.length} tests réussis`;
