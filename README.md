# PoGo Dex

*Web App to create and follow your own Pokemon Go collection.*

Suivi personnel de ta collection Pokémon GO : collections Normal, Obscur (ou Purifié),
Chanceux, Méga, Dynamax, Gigamax, Costume, avec les options Chromatique,
Formes régionales et Autres formes.
HTML, CSS et JavaScript natifs : aucune dépendance, aucune étape de build.

## Lancer l'application

Depuis le dossier du projet :

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Puis ouvrir http://127.0.0.1:8765. Les tests sont sur http://127.0.0.1:8765/tests/. Ils travaillent
sur leur propre clé de stockage (`pogodex:test`) et ne touchent jamais à tes collections.

Un serveur est nécessaire (et pas un double-clic sur `index.html`) car les navigateurs
bloquent les modules JavaScript ouverts en `file://`.

## Structure

```
index.html              coquille de l'app (barre du haut, dialogues, toasts)
css/styles.css          design system clair/sombre, responsive
js/app.js               point d'entrée : routeur par hash, export/import, thème
js/config.js            choix du stockage ('local' ou 'supabase'), sans clé
js/config.local.js      tes clés Supabase (ignoré par git, modèle : config.local.example.js)
js/auth.js              connexion Supabase par lien magique (e-mail)
js/data/                Pokédex généré (ne pas éditer) + construction des entrées
data/                   sources : instantané GO Hub, ancienne liste d'Obscurs, corrections manuelles
js/domain/              règles métier : éligibilité, progression, données d'exemple
js/storage/             contrat StorageAdapter + implémentations localStorage / Supabase
js/ui/                  vues : accueil, collection, dialogues, utilitaires DOM
scripts/build_pokedex.py  fusionne PokeAPI + data/ en un Pokédex prêt à l'emploi
scripts/extract_pogohub.js  à coller dans la console sur GO Hub pour rafraîchir l'instantané
supabase/schema.sql     tables + sécurité RLS pour la future synchronisation
tests/                  tests sans dépendance, exécutés dans le navigateur
```

## Purifiés

Un Pokémon purifié est toujours un ancien Obscur. « Purifié » n'est donc pas un type : c'est une
option qui n'apparaît qu'avec le type Obscur. La collection contient les mêmes Pokémon qu'une
collection Obscur, s'affiche en bleu sous le nom « Purifié », et l'option se choisit à la création.
Les anciennes collections de type Purifié sont converties automatiquement.

## Costumes

Le type « Costume » contient 333 Pokémon costumés, une case par tenue (Pikachu Sacha, Évoli
Couronne, Ectoplasma Halloween…) : les 329 de la collection godex.site, plus 4 relevés sur
[margxt.fr](https://www.margxt.fr/guide-les-pokemon-deguises-dans-pokemon-go/) et absents de godex
au 19/12/2026 (Saquedeneu, Bouldeneu, Axoloto de Paldea et Terraiste en tenue des fêtes).
Trois autres costumes margxt (Pikachu Chapeau et pèlerine, Combinaison spatiale Cosmog, Blouson
d'université) ont été retirés : ce sont les mêmes que Pikachu Halloween, PXP et WCS25 de godex
(images identiques), voir `_doublonsRetires` dans `data/costumes.json`. La liste est dans
`data/costumes.json` : une ligne `[numéro, nom godex, image]`, et une section `margxt` à part. Pour ajouter un costume, ajouter
sa ligne puis relancer `python3 scripts/build_pokedex.py`. La page godex demande d'être
connecté pour être lue.

- Images : godex.site (`images/pokemons/regular/` et `shiny/`), et margxt.fr pour les 7 ajoutés.
- Clés de stockage : `c-` suivi du nom d'image (`c-0025_ash-male`). Ne pas renommer une image
  déjà présente, sinon les coches de ce costume seraient perdues.
- Options : Chromatique seulement. Formes régionales, exclusivités et « une case par
  forme » n'ont pas de sens ici (Ponyta de Galar costumé est rangé dans Galar, Axoloto de
  Paldea dans Paldea).
- Chromatique : aucune source ne dit costume par costume s'il existe en shiny. En attendant,
  un costume suit son espèce.

## Autres formes

L'option « Autres formes » (collections Normal et Chanceux) remplace une espèce par une case pour
chacune de ses formes : 287 cases pour 73 espèces.

- 73 venaient déjà des exclusivités régionales (Sancoki, Prismillon, Plumeline, Flabébé…) et
  des fusions (Kyurem, Necrozma, Sylveroy).
- 177 viennent des pages régionales de GO Hub (`data/gohub-forms.json`) : Motisma (6 cases),
  Deoxys, Arceus (18 types), Cheniselle, Vivaldaim, Forces de la Nature, Genesect, Pitrouille,
  Zygarde, Exagide, Zacian, Famignol… avec « sorti » et « chromatique » forme par forme, et les
  images GO Hub. Quand GO Hub liste l'espèce à côté de ses formes, elle devient « Forme normale »
  (« Mâle » pour les espèces à forme femelle), sauf si elle double une forme par défaut
  (Darumacho = Mode Normal, Pitrouille = Taille Normale).
- Écarté volontairement : Mewtwo Armure (c'est un costume, dans le type Costume).
- Météno : 8 cases. GO Hub les dit toutes non sorties, mais l'app considère Météno sorti
  (margxt.fr). Seuls les noyaux rouge (hémisphère Nord) et bleu (hémisphère Sud) ont une zone
  connue, pendant les Pluies de Météno : ils sont cochables, les 5 autres noyaux et la Forme
  Météore sont « à venir ». Correction dans `GOHUB_FORM_FIX` de `scripts/build_pokedex.py`.
- Les espèces déjà gérées gardent leurs clés de stockage : une forme GO Hub ne les remplace pas.

- 37 de plus pour Zarbi (28 lettres, de A à Z plus ! et ?) et Spinda (9 motifs). GO Hub ne
  les liste pas dans ses pages régionales mais a leurs icônes du jeu
  (`images/ingame/normal/pm201.fUNOWN_A.icon.png`, chromatique en `.s.icon.png`). Sortie et
  chromatique d'après pokemongo.fandom.com : les 28 lettres sont chromatiques depuis Zarbi Q
  (GO Fest 2026 Tokyo), les 9 motifs de Spinda aussi. Section `ingameForms` de
  `data/gohub-forms.json`, à tenir à jour à la main.

Rafraîchir : coller `scripts/extract_gohub_forms.js` dans la console d'une page GO Hub, coller le
résultat dans `data/gohub-forms.json` (clés `forms` et `base`, garder `ingameForms`), relancer `python3 scripts/build_pokedex.py`.

## Formes régionales et autres formes « uniquement »

Les cases « Formes régionales » et « Autres formes » **ajoutent** ces formes à la collection.
Juste en dessous, « Formes régionales uniquement » et « Autres formes uniquement » font une
collection qui **ne montre que** ces formes, comme « Exclusivités régionales uniquement » :

- cocher « uniquement » coche aussi la case du dessus, la décocher retire le « uniquement » ;
- les deux « uniquement » ensemble : formes régionales et autres formes côte à côte ;
- modifiables à tout moment depuis la collection, les coches sont gardées.

## Exclusivités régionales

Les Pokémon qu'on ne trouve que dans certaines zones du monde (Tauros en Amérique du Nord,
Canarticho en Asie, M. Mime en Europe…) viennent de la
[liste GO Hub](https://pokemongohub.net/post/wiki/regional-pokemon-list/), recopiée dans
`data/regional-exclusives.json` avec les zones en français. On les retrouve avec le filtre
« 🌍 Exclusivités régionales » de n'importe quelle collection qui en contient, et l'étiquette
« 🌍 Exclusif » ou la zone sur chaque carte.

L'option « Exclusivités régionales uniquement » a été retirée de la création (19/12/2026). Une
ancienne collection qui l'avait (ou de l'ancien type « Exclusivités régionales », convertie
automatiquement) garde son interrupteur en haut de la collection, pour pouvoir l'éteindre.

Pour Sancoki, Plumeline, Prismillon, Couafarel, Flabébé, etc., seules certaines formes sont
régionales. L'option **« Autres formes »** (une case par forme, collections Normal et Chanceux) remplace alors
l'espèce par chacune de ses formes disponibles dans Pokémon GO, avec sa zone : 11 espèces,
61 formes (dont les 18 motifs de Prismillon, d'après le
[guide GO Hub](https://pokemongohub.net/post/guide/guide-collecting-all-vivillon-patterns/)).
Les coches « par espèce » et « par forme » sont distinctes et conservées quand on bascule l'option.

Mettre à jour : modifier `data/regional-exclusives.json` (sections `species`, `keys`, `variants`)
puis relancer `python3 scripts/build_pokedex.py`. Les noms français et les types des formes
viennent de PokeAPI (`pokemon-form/<nom>`), leurs images de GO Hub (`data/gohub-images.json`).

## Réorganiser les collections

Sur l'accueil, fais glisser la poignée ⠿ d'une carte (souris ou doigt) pour changer l'ordre.
Au clavier : Tab jusqu'à la poignée, puis flèches, Début ou Fin. Échap pendant un glisser
annule. L'ordre est enregistré dans le champ `order` de chaque collection (`position` côté Supabase).

## Mettre à jour les données

Les 9 régions (1025 espèces) sont incluses. Les données de jeu viennent de
[Pokémon GO Hub](https://db.pokemongohub.net/fr/tools/pokedex) :

1. Ouvrir https://db.pokemongohub.net/fr/tools/pokedex, ouvrir la console du navigateur,
   y coller `scripts/extract_pogohub.js`.
2. Coller le JSON obtenu dans `data/pogohub-snapshot.json`.
3. Lancer `python3 scripts/build_pokedex.py` (régénère `js/data/pokedex.generated.js`).

Corrections à la main (un Obscur manquant, un shiny sorti hier...) : `data/overrides.json`,
puis relancer le script. Ne jamais éditer `pokedex.generated.js` directement.

## Passer à Supabase (synchronisation entre appareils)

Avant de basculer : exporter une sauvegarde JSON depuis l'app (bouton Exporter).

1. Créer un projet sur supabase.com, puis coller `supabase/schema.sql` dans SQL Editor et
   l'exécuter. Le script peut être relancé sans risque. Il ouvre les tables aux seuls
   utilisateurs connectés (`grant … to authenticated`, nécessaire depuis 2026) et active la
   sécurité ligne par ligne : chaque compte ne voit que ses collections.
2. Authentication > URL Configuration : mettre `http://127.0.0.1:8765` en Site URL et ajouter
   `http://127.0.0.1:8765/**` aux Redirect URLs (plus tard, l'adresse du site en ligne).
3. Copier `js/config.local.example.js` en `js/config.local.js` et y mettre `url` et
   `publishableKey` (clé `sb_publishable_…`). Ce fichier est dans `.gitignore` : aucune clé dans
   le code versionné. Jamais la clé secrète (`sb_secret_…`) dans l'app.
4. Recharger l'app : écran de connexion, lien magique par e-mail. À la première connexion,
   si le compte est vide, l'app propose d'y copier les collections du navigateur.

Connexion par mot de passe (utile sur iPhone) :
- Une app ajoutée à l'écran d'accueil de l'iPhone a son propre stockage, séparé de Safari ;
  un lien e-mail s'ouvre toujours dans Safari, donc il ne peut pas la connecter.
- Se connecter une fois par lien (sur ordinateur par exemple), ouvrir « Compte » et définir un
  mot de passe (8 caractères minimum). Ensuite : e-mail + mot de passe sur n'importe quel appareil.
- « Mot de passe oublié ? » envoie un e-mail ; son lien reconnecte et ouvre « Compte » pour en
  choisir un nouveau (`type=recovery` dans l'adresse de retour).

Connexion avec Google (facultative) :
1. console.cloud.google.com > Google Auth Platform : écran de consentement (Branding), puis
   Data Access : ajouter le scope `openid`.
2. Clients > Create client > Web application. Authorized JavaScript origins :
   `http://127.0.0.1:8765`. Authorized redirect URIs :
   `https://zwjmkglsxbvxqftyoamn.supabase.co/auth/v1/callback`.
3. Supabase > Authentication > Sign In / Providers > Google : activer, coller le Client ID et
   le Client Secret. Le secret reste dans Supabase, jamais dans l'app.
4. Le bouton « Continuer avec Google » apparaît tout seul : l'app lit `/auth/v1/settings` et ne
   le montre que si Google est activé.

Fonctionnement :
- `js/auth.js` : connexion par lien magique, mot de passe ou Google (flux implicite, sans SDK), session dans
  `localStorage` (`pogodex:session`), jeton renouvelé automatiquement avant expiration.
- `js/storage/supabase.js` : même contrat que le stockage local, via l'API REST. Lecture par
  pages de 1000 lignes (plafond de Supabase). L'import passe par la fonction SQL
  `replace_all` : une seule transaction, tout ou rien.
- Limite du plan gratuit : Supabase n'envoie que quelques e-mails de connexion par heure.
  Une connexion dure longtemps sur un appareil, ce n'est gênant qu'au premier essai.
- Pour revenir au stockage navigateur : supprimer `js/config.local.js` (ou y mettre
  `storage: 'local'`).

## Mise en ligne (GitHub Pages)

Le site est publié par `.github/workflows/deploy.yml` à chaque envoi sur `main`. Le robot
copie `index.html`, `css/` et `js/` dans un dossier `_site`, y écrit `js/config.local.js` à
partir de deux variables du dépôt, puis publie. Aucune clé n'est dans le dépôt.

1. Dépôt GitHub public (GitHub Pages est gratuit pour les dépôts publics).
2. Settings > Pages > Source : « GitHub Actions ».
3. Settings > Secrets and variables > Actions > onglet Variables : `SUPABASE_URL` et
   `SUPABASE_PUBLISHABLE_KEY` (la clé `sb_publishable_…` ; le robot refuse toute autre clé).
4. Supabase > Authentication > URL Configuration : ajouter
   `https://<compte>.github.io/<dépôt>/**` aux Redirect URLs (et en Site URL si le site en
   ligne devient l'adresse principale).

## Données

- Noms français et types : PokeAPI (pokeapi.co).
- Images : GO Hub pour toutes les espèces et toutes les formes (db.pokemongohub.net/images/pokemon,
  ou les icônes du jeu pour Zarbi, Spinda et Prismillon Poké Ball). Les correspondances qui ne
  suivent pas le numéro (Deoxys = `386-normal`, Miaouss de Galar = `52-galarian`, Sancoki Mer
  Orient = `422-east-sea`) sont dans `data/gohub-images.json`, vérifiées image par image, en
  normal et en chromatique. Une entrée absente de ce fichier garde son sprite PokeAPI HOME.
- Costumes : 309 sur 333 ont leur icône du jeu GO Hub (`images/ingame/normal/pm25.cHOLIDAY_2016.icon.png`).
  GO Hub ne nomme ses costumes que par code interne : chaque costume godex a été relié à son
  image en comparant les images (meilleure affectation par espèce), puis vérifié à l'œil
  (section `costumes` de `data/gohub-images.json`). Les 24 autres gardent godex ou margxt :
  absents de GO Hub (Pitrouille, Banshitrouye, Mordudor, Théffroi, Polthégeist, Ramoloss
  2020…, Friede). Les clones (Florizarre, Dracaufeu, Tortank) n'existent pas en chromatique :
  l'app montre leur image normale.
- Sortie dans le jeu, shiny, Dynamax, Méga, Gigamax : Pokémon GO Hub (instantané daté dans
  `data/pogohub-snapshot.json`).
- Les 1025 espèces sont affichées. Les 65 pas encore sorties dans Pokémon GO apparaissent en
  pointillés, ne se cochent pas, ne comptent pas dans la progression ni dans « Il me manque ».
  Le jour où l'une sort, relancer le build suffit : sa clé (son numéro) ne change pas.
  GO Hub annonce par exemple « 90 sur 147 » pour Paldea parce qu'il compte aussi les formes
  (Tapatoès ×4, Nigirigon ×3…) ; en espèces, c'est 76 sur 120 chez GO Hub, 78 ici (voir plus bas).
- Méga, Gigamax et fusions : toutes celles que GO Hub connaît, sorties ou non (98 Méga dont 34 à
  venir, 32 Gigamax dont 14 à venir). Les non sorties s'affichent comme les espèces non sorties.
  Images : `db.pokemongohub.net/images/pokemon/<forme>.webp` (et `/shiny/…`).
  Les clés de stockage des 82 Méga et Gigamax d'avant sont figées dans
  `data/legacy-form-keys.json` : ne pas y toucher, les coches en dépendent.
- Fusions (Kyurem Noir et Blanc, Necrozma Crinière du Couchant, Ailes de l'Aurore et Ultra,
  Sylveroy Cavalier du Froid et d'Effroi) : avec l'option « Autres formes », à côté de la
  forme normale de l'espèce.
- Dynamax : seuls les Pokémon déjà disponibles en Dynamax sont listés. Ni GO Hub ni margxt.fr
  ne publient la liste de ceux à venir.
- Sources divergentes au 19/12/2026 : margxt.fr considère Virovent, Virevorreur et Météno
  comme sortis, GO Hub non. L'app suit margxt pour ces trois-là (`releasedAdd` dans
  `data/overrides.json`, sans version chromatique faute de source). Pour Melmetal Gigamax,
  sorti chez GO Hub mais pas chez margxt, l'app suit GO Hub.
- Obscurs : **liste partielle**. GO Hub ne publie pas de liste complète. On combine Kanto
  (tous sauf exceptions), l'ancienne liste pogoapi.net (jusqu'au n°591) et les 93 « meilleurs
  Obscurs » de GO Hub. Les manques se complètent dans `data/overrides.json` (`shadowAdd`).
- Formes régionales (Alola, Galar, Hisui, Paldea) : 57 formes sorties, d'après GO Hub. Elles
  sont rangées dans la région qui les a introduites (Goupix d'Alola apparaît dans le filtre
  Alola), avec leurs propres types. On les ajoute avec l'option « Formes régionales »
  (Normal, Obscur, Chanceux ou Dynamax), modifiable à tout moment, les coches sont
  conservées. Pour ne voir qu'elles, le filtre « Formes régionales » de la collection suffit.
  Les anciennes collections de type « Régional » sont converties automatiquement. Aucune forme régionale
  n'est marquée Obscur pour l'instant, faute de source fiable.
