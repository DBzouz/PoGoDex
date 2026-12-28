#!/usr/bin/env python3
"""Génère js/data/pokedex.generated.js en fusionnant :

  - PokeAPI                         noms FR, types, génération, légendaire/fabuleux, sprites des formes
  - data/pogohub-snapshot.json      disponibilités Pokémon GO (sortie, shiny, Dynamax, Méga, Gigamax)
  - data/shadow.json               Obscurs sortis (espèces, formes régionales, formes), d'après margxt.fr
  - data/regional-exclusives.json   exclusivités régionales (zones), d'après GO Hub
  - data/gohub-forms.json           autres formes des espèces, d'après GO Hub
  - data/gohub-images.json          images GO Hub vérifiées (espèces, formes régionales, exclusivités)
  - data/costumes.json              Pokémon costumés, d'après godex.site et margxt.fr
  - data/overrides.json             corrections manuelles

Usage :
    python3 scripts/build_pokedex.py

Les réponses PokeAPI sont mises en cache dans .cache/pokeapi/ : seul le premier
lancement est long (environ 2000 requêtes). Bibliothèque standard uniquement.
"""
import json
import sys
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = ROOT / ".cache" / "pokeapi"
OUT = ROOT / "js" / "data" / "pokedex.generated.js"
API = "https://pokeapi.co/api/v2"
MAX_DEX = 1025

TYPES_FR = {
    "normal": "Normal", "fighting": "Combat", "flying": "Vol", "poison": "Poison",
    "ground": "Sol", "rock": "Roche", "bug": "Insecte", "ghost": "Spectre",
    "steel": "Acier", "fire": "Feu", "water": "Eau", "grass": "Plante",
    "electric": "Électrik", "psychic": "Psy", "ice": "Glace", "dragon": "Dragon",
    "dark": "Ténèbres", "fairy": "Fée",
}

# Suffixe GO Hub -> suffixe du nom de variété PokeAPI.
VARIANT_SUFFIX = {
    "Mega": "-mega", "Mega_X": "-mega-x", "Mega_Y": "-mega-y", "Mega_Z": "-mega-z",
    "Primal": "-primal", "Gigantamax": "-gmax",
    "Alola": "-alola", "Galarian": "-galar", "Hisuian": "-hisui", "Paldea": "-paldea",
    "Paldean_Combat_Breed": "-paldea-combat-breed", "Paldean_Blaze_Breed": "-paldea-blaze-breed",
    "Paldean_Aqua_Breed": "-paldea-aqua-breed",
    "Galarian_Standard": "-galar-standard", "Galarian_Zen": "-galar-zen",
}

# Fusions : suffixe GO Hub -> suffixe de variété PokeAPI (pour les types).
FUSION_SUFFIX = {
    "Black": "-black", "White": "-white", "Dusk_Mane": "-dusk", "Dawn_Wings": "-dawn",
    "Ultra": "-ultra", "Ice_Rider": "-ice", "Shadow_Rider": "-shadow",
}


# Autres formes GO Hub (data/gohub-forms.json) :
# - espèce écartée : Mewtwo Armure est un costume (type Costume).
GOHUB_FORMS_SKIP = {150}
# - corrections forme par forme. Météno est sorti (data/overrides.json, d'après margxt.fr) mais
#   GO Hub dit ses 8 formes non sorties. D'après le joueur (2026-12-21), les noyaux rouge,
#   jaune et vert sont sortis ; le noyau bleu aussi (2026-12-22, hémisphère Sud seulement, comme
#   le rouge dans l'hémisphère Nord). Les autres noyaux et la Forme Météore restent à venir.
#   Les zones des noyaux rouge et bleu viennent de la liste des exclusivités régionales GO Hub.
GOHUB_FORM_FIX = {
    "774-Red": {"released": True, "exclusive": "Hémisphère Nord (pendant les Pluies de Météno)"},
    "774-Yellow": {"released": True},
    "774-Green": {"released": True},
    "774-Blue": {"released": True, "exclusive": "Hémisphère Sud (pendant les Pluies de Météno)"},
}
# - formes qui n'apparaissent qu'en combat (logo « Forme réservée au combat » sur la carte).
BATTLE_FORMS = {"681-sword-form", "877-hangry", "774-meteor", "778-busted", "845-gulping", "845-gorging"}
# - formes absentes de GO Hub et de PokeAPI côté variantes : Mimiqui Déguisée / Démasquée.
#   Images GO Hub vérifiées (778-disguised, 778-busted) ; sprite PokeAPI 10143 = mimikyu-busted.
EXTRA_VARIANTS = {
    778: [("disguised", "Forme Déguisée", 778), ("busted", "Forme Démasquée", 10143)],
}
# - ordre imposé quand l'ordre alphabétique n'a pas de sens.
GOHUB_FORM_ORDER = {774: ["Red", "Orange", "Yellow", "Green", "Blue", "Indigo", "Violet", "Meteor"]}
# - espèces dont GO Hub liste à la fois l'espèce et sa forme par défaut (Darumacho = Mode Normal) :
#   on ne garde que les formes nommées, pour éviter deux cases identiques.
GOHUB_BASE_IS_DUPLICATE = {555, 710, 711, 718, 855, 875, 925, 964}
# - formes par défaut, affichées en premier (dans cet ordre : "Zero" avant "Hero" pour Superdofin).
GOHUB_DEFAULT_FORMS = [
    "Normal", "Plant", "Overcast", "Altered", "Land", "Standard", "Spring", "Incarnate", "Ordinary",
    "Aria", "Shield_Form", "Average", "Fifty_Percent", "Confined", "Amped", "Phony", "Male", "Full_Belly",
    "Zero", "Hero", "Single_Strike", "Family_Of_Four", "Two-Segment_Form", "Roaming",
    "Counterfeit", "Unremarkable",
]
# - noms laissés en anglais par GO Hub.
FORM_LABEL_FR = {"Fifty Percent": "Forme 50 %", "Ten Percent": "Forme 10 %", "School": "Forme Banc",
                 "Ice": "Tête de Gel", "Noice": "Tête Dégel", "Normal": "Normal"}


def form_label(name, species_name):
    """Nom de forme sans le nom de l'espèce : "Deoxys (Forme Attaque)" -> "Forme Attaque"."""
    label = name.replace(species_name, "").strip().strip("()").strip(" -")
    return FORM_LABEL_FR.get(label, label)


def gohub_slug(dex, variant=""):
    """Nom d'image GO Hub : "6-Mega_X" -> "6-mega-x" (images/pokemon/<slug>.webp)."""
    return f"{dex}-{variant}".lower().replace("_", "-") if variant else str(dex)


# Une forme régionale est rangée dans la génération de la région qui l'a introduite.
REGIONAL_GEN = {"Alola": 7, "Galarian": 8, "Hisuian": 8, "Paldea": 9, "Paldean": 9}


def get(path):
    """GET JSON PokeAPI avec cache disque."""
    cached = CACHE / (path.strip("/").replace("/", "_") + ".json")
    if cached.exists():
        return json.loads(cached.read_text(encoding="utf-8"))
    req = urllib.request.Request(f"{API}/{path}", headers={"User-Agent": "pogo-dex-builder"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    cached.write_text(json.dumps(data), encoding="utf-8")
    return data


def fetch_species(dex):
    species = get(f"pokemon-species/{dex}")
    pokemon = get(f"pokemon/{dex}")
    return {
        "dex": dex,
        "name": next(n["name"] for n in species["names"] if n["language"]["name"] == "fr"),
        "gen": int(species["generation"]["url"].rstrip("/").split("/")[-1]),
        "types": [t["type"]["name"] for t in pokemon["types"]],
        "mythical": species["is_mythical"],
        "legendary": species["is_legendary"],
        "species_name": species["name"],
        "default_variety": next(v["pokemon"]["name"] for v in species["varieties"] if v["is_default"]),
        # nom de variété -> identifiant PokeAPI (sert aux sprites des formes)
        "varieties": {
            v["pokemon"]["name"]: int(v["pokemon"]["url"].rstrip("/").split("/")[-1])
            for v in species["varieties"]
        },
    }


def variety_id(s, suffix):
    """Identifiant PokeAPI d'une forme : "raichu" + "-alola", sinon "toxtricity-amped" + "-gmax"."""
    for base in (s["species_name"], s["default_variety"]):
        if base + suffix in s["varieties"]:
            return s["varieties"][base + suffix]
    return None


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    snap = load("pogohub-snapshot.json")
    shadow_data = load("shadow.json")
    ov = load("overrides.json")
    excl = load("regional-exclusives.json")
    excl_species = {e["dex"]: e for e in excl["species"]}
    excl_keys = {e["key"]: e["zone"] for e in excl["keys"]}

    with ThreadPoolExecutor(max_workers=12) as pool:
        species = list(pool.map(fetch_species, range(1, MAX_DEX + 1)))
    by_dex = {s["dex"]: s for s in species}

    released = (set(range(1, MAX_DEX + 1)) - set(snap["notReleased"]) | set(ov["releasedAdd"])) - set(ov["releasedRemove"])
    no_shiny = (set(snap["noShiny"]) | set(ov["shinyRemove"])) - set(ov["shinyAdd"])
    dynamax = (set(snap["dynamax"]) | set(ov.get("dynamaxAdd", []))) - set(ov.get("dynamaxRemove", []))
    dynamax_forms = set(ov.get("dynamaxForms", []))
    dynamax_only = set(ov.get("dynamaxOnly", []))
    shadow = (set(shadow_data["species"]) | set(ov["shadowAdd"])) - set(ov["shadowRemove"])
    shadow_forms = set(shadow_data["regional"]) | set(shadow_data["variants"])

    # Images GO Hub vérifiées (data/gohub-images.json) : espèces, formes régionales, exclusivités.
    gimg = load("gohub-images.json")

    def gohub_image(key):
        """{"goHub": slug} ou {"goIcon": icône du jeu} si GO Hub a l'image, sinon {} (sprite PokeAPI)."""
        v = gimg["forms"].get(key)
        if not v:
            return {}
        return {"goIcon": v[5:]} if v.startswith("icon:") else {"goHub": v}

    rows = []
    for s in species:
        rel = s["dex"] in released
        rows.append({
            "dex": s["dex"], "name": s["name"], "gen": s["gen"], "types": s["types"],
            "mythical": s["mythical"], "legendary": s["legendary"],
            "released": rel,
            "shiny": rel and s["dex"] not in no_shiny,
            # Pas de garde-fou « fabuleux » : Darkrai existe en obscur (margxt, GO Hub).
            "shadow": rel and s["dex"] in shadow,
            "dynamax": rel and s["dex"] in dynamax,
            # Sorti seulement en Dynamax (overrides.json > dynamaxOnly) : « pas encore sorti » ailleurs.
            **({"dynamaxOnly": True} if s["dex"] in dynamax_only else {}),
            # Exclusivité régionale : zone où il apparaît, et si seules certaines formes le sont.
            "exclusive": excl_species.get(s["dex"], {}).get("zone"),
            "exclusiveByForm": excl_species.get(s["dex"], {}).get("byForm", False),
            "goHub": gimg["base"].get(str(s["dex"]), str(s["dex"])),
        })

    # Méga et Gigamax, sorties ou non. Image : GO Hub. Clé : figée pour les formes déjà
    # connues (data/legacy-form-keys.json), sinon tirée du nom GO Hub ("359-mega-z").
    legacy_keys = load("legacy-form-keys.json")["keys"]
    form_unreleased = set(ov.get("formReleasedRemove", []))
    forms, missing_sprites = [], []
    gmax_items = sorted([*snap["gigantamax"], *ov.get("gigantamaxAdd", [])], key=lambda f: f["dex"])
    for kind, items in (("mega", snap["mega"]), ("gmax", gmax_items)):
        for f in items:
            s = by_dex[f["dex"]]
            variant = f.get("variant", "Gigantamax")
            key = legacy_keys.get(f"{f['dex']}-{variant}") or gohub_slug(f["dex"], variant).replace("gigantamax", "gmax")
            pid = variety_id(s, VARIANT_SUFFIX.get(variant, ""))
            forms.append({
                "key": key, "dex": f["dex"], "form": kind, "name": f["name"],
                "spriteId": pid or f["dex"], "goHub": gohub_slug(f["dex"], variant),
                "shiny": f["shiny"], "released": f.get("released", True) and f["dex"] in released,
            })
            if key in form_unreleased:   # overrides.json > formReleasedRemove : pas encore sortie
                forms[-1].update(released=False, shiny=False)

    # Formes régionales : clé, types et génération propres.
    for f in snap.get("regional", []):
        s = by_dex[f["dex"]]
        suffix = VARIANT_SUFFIX[f["variant"]]
        sprite = variety_id(s, suffix)
        if sprite is None:
            missing_sprites.append(f["name"])
            continue  # sans identifiant PokeAPI, ni sprite ni types fiables : on n'invente rien
        region = f["variant"].split("_")[0]
        forms.append({
            "key": f"{f['dex']}{suffix}",            # ex. "26-alola", "128-paldea-combat-breed"
            "dex": f["dex"], "form": "regional", "name": f["name"], "spriteId": sprite,
            "shiny": f["shiny"] and f["dex"] in released,
            "gen": REGIONAL_GEN[region],
            "region": {"Alola": "Alola", "Galarian": "Galar", "Hisuian": "Hisui"}.get(region, "Paldea"),
            "types": [t["type"]["name"] for t in get(f"pokemon/{sprite}")["types"]],
            "exclusive": excl_keys.get(f"{f['dex']}{suffix}"),
            **gohub_image(f"{f['dex']}{suffix}"),
        })

    # Variantes de forme (Sancoki Mer Orient, Plumeline Style Hula, motifs de Prismillon…).
    # Chaque forme devient une entrée ; la forme par défaut aussi, pour que l'espèce soit
    # entièrement remplacée par ses formes quand une collection les affiche une par une.
    variants, missing_variants = [], []

    # Fusions (Kyurem Noir, Necrozma Crinière du Couchant, Sylveroy Cavalier du Froid…) :
    # elles s'ajoutent aux formes de l'espèce, précédées de sa forme normale.
    for dex in sorted({f["dex"] for f in snap.get("fusion", [])}):
        s, row = by_dex[dex], next(r for r in rows if r["dex"] == dex)
        variants.append({"key": f"{dex}-normal", "dex": dex, "form": "variant", "label": "Forme normale",
                         "spriteId": dex, "goHub": gohub_slug(dex), "types": row["types"], "exclusive": None,
                         "released": row["released"], "shiny": row["shiny"]})
        for f in (x for x in snap["fusion"] if x["dex"] == dex):
            pid = variety_id(s, FUSION_SUFFIX.get(f["variant"], ""))
            label = f["name"].replace(row["name"], "").strip(" -") or f["name"]
            variants.append({
                "key": gohub_slug(dex, f["variant"]), "dex": dex, "form": "variant", "label": label,
                "spriteId": pid or dex, "goHub": gohub_slug(dex, f["variant"]),
                "types": [t["type"]["name"] for t in get(f"pokemon/{pid}")["types"]] if pid else row["types"],
                "exclusive": None, "released": f["released"] and row["released"], "shiny": f["shiny"],
            })

    for dex_str, items in excl.get("variants", {}).items():
        s = by_dex[int(dex_str)]
        if int(dex_str) not in released:
            continue
        for v in items:
            try:
                pf = get(f"pokemon-form/{v['form']}")
            except Exception:
                # PokeAPI nomme parfois la forme par défaut comme l'espèce ("shellos" au lieu de "shellos-west").
                try:
                    pf = get(f"pokemon-form/{v['form'].rsplit('-', 1)[0]}")
                except Exception:
                    missing_variants.append(v["form"])
                    continue
            variety = pf["pokemon"]["name"]
            vid = int(pf["pokemon"]["url"].rstrip("/").split("/")[-1])
            suffix = pf["form_name"] or v["form"].split("-", 1)[1]
            if variety != s["default_variety"]:
                sprite = vid                                  # variété à part (Plumeline Style Hula = 10123)
            elif pf["is_default"]:
                sprite = s["dex"]                             # forme par défaut de l'espèce
            else:
                sprite = f"{s['dex']}-{pf['form_name']}"     # forme cosmétique ("422-east")
            label = next((n["name"] for n in pf["form_names"] if n["language"]["name"] == "fr"), suffix)
            variants.append({
                "key": f"{s['dex']}-{suffix}", "dex": s["dex"], "form": "variant",
                "label": label, "spriteId": sprite,
                "types": [t["type"]["name"] for t in get(f"pokemon/{vid}")["types"]],
                "exclusive": v["zone"],
                "released": v.get("released", True),
                **gohub_image(f"{s['dex']}-{suffix}"),
            })

    # Autres formes de GO Hub (Motisma Hélice, Deoxys Forme Attaque, Arceus par type…).
    # Les espèces déjà gérées plus haut gardent leurs formes et leurs clés (les coches en dépendent).
    gf = load("gohub-forms.json")
    known = {v["dex"] for v in variants}
    added_forms = 0
    for dex in sorted({int(f["slug"].split("-")[0]) for f in gf["forms"]}):
        if dex in known or dex in GOHUB_FORMS_SKIP or dex not in by_dex:
            continue
        s, row = by_dex[dex], next(r for r in rows if r["dex"] == dex)
        items = [f for f in gf["forms"] if int(f["slug"].split("-")[0]) == dex]
        suffix_of = lambda f: f["slug"].split("-", 1)[1]
        rank = lambda f: GOHUB_DEFAULT_FORMS.index(suffix_of(f)) if suffix_of(f) in GOHUB_DEFAULT_FORMS else len(GOHUB_DEFAULT_FORMS)
        order = GOHUB_FORM_ORDER.get(dex)
        items.sort(key=lambda f: (order.index(suffix_of(f)),) if order else (rank(f), suffix_of(f)))
        base = next((b for b in gf["base"] if b["slug"] == str(dex)), None)
        if base and dex not in GOHUB_BASE_IS_DUPLICATE:
            gender = any(suffix_of(f) == "Female" for f in items)
            label = "Mâle" if gender else (form_label(base["name"], row["name"]) or "Forme normale")
            variants.append({"key": f"{dex}-normal", "dex": dex, "form": "variant", "label": label,
                             "spriteId": dex, "goHub": gohub_slug(dex), "types": row["types"], "exclusive": None,
                             "released": row["released"] and base["released"], "shiny": row["shiny"] and base["shiny"]})
        for f in items:
            suffix = suffix_of(f)
            pid = variety_id(s, "-" + suffix.lower().replace("_", "-"))
            variants.append({
                "key": gohub_slug(dex, suffix), "dex": dex, "form": "variant",
                "label": form_label(f["name"], row["name"]) or suffix.replace("_", " "),
                "spriteId": pid or dex, "goHub": gohub_slug(dex, suffix),
                "types": [t["type"]["name"] for t in get(f"pokemon/{pid}")["types"]] if pid else row["types"],
                "exclusive": None, "released": row["released"] and f["released"], "shiny": f["shiny"] and row["shiny"],
                **GOHUB_FORM_FIX.get(f["slug"], {}),
            })
            if f["slug"] in GOHUB_FORM_FIX:
                variants[-1]["released"] = row["released"] and variants[-1]["released"]
            added_forms += 1

    # Formes absentes des pages régionales GO Hub mais présentes dans ses images du jeu :
    # Zarbi (28 lettres) et Spinda (9 motifs). Image : "goIcon" (images/ingame de GO Hub).
    for dex_str, items in ((k, v) for k, v in gf.get("ingameForms", {}).items() if not k.startswith("_")):
        dex = int(dex_str)
        if dex in known or dex not in by_dex:
            continue
        row = next(r for r in rows if r["dex"] == dex)
        for f in items:
            variants.append({
                "key": f"{dex}-{f['key']}", "dex": dex, "form": "variant", "label": f["label"],
                "spriteId": dex, "goIcon": f["icon"], "types": row["types"], "exclusive": None,
                "released": row["released"] and f["released"], "shiny": row["shiny"] and f["shiny"],
            })
            added_forms += 1

    # Formes ajoutées à la main (EXTRA_VARIANTS), puis marquage des formes de combat.
    for dex, items in EXTRA_VARIANTS.items():
        if dex in {v["dex"] for v in variants}:
            continue
        row = next(r for r in rows if r["dex"] == dex)
        for suffix, label, sprite in items:
            variants.append({
                "key": f"{dex}-{suffix}", "dex": dex, "form": "variant", "label": label,
                "spriteId": sprite, "goHub": f"{dex}-{suffix}", "types": row["types"], "exclusive": None,
                "released": row["released"], "shiny": row["shiny"],
            })
            added_forms += 1
    for v in variants:
        if v["key"] in BATTLE_FORMS:
            v["battle"] = True
    # Formes Dynamax une par une (overrides.json > dynamaxForms) : formes régionales et variantes.
    for item in [*forms, *variants]:
        if item["key"] in dynamax_forms:
            item["dynamax"] = True
    split = {v["dex"] for v in variants if v.get("dynamax")}
    for r in rows:
        if r["dex"] in split:
            r["dynamaxByForm"] = True   # collections Dynamax : une case par forme, pas par espèce
    missing_dyn = dynamax_forms - {x["key"] for x in [*forms, *variants]}
    if missing_dyn:
        print("Formes Dynamax introuvables : " + ", ".join(sorted(missing_dyn)), file=sys.stderr)
    missing_battle = BATTLE_FORMS - {v["key"] for v in variants}
    if missing_battle:
        print("Formes de combat introuvables : " + ", ".join(sorted(missing_battle)), file=sys.stderr)

    # Costumes (collection godex.site) : une case par tenue. Clé tirée du nom d'image godex,
    # stable tant que godex ne renomme pas l'image : "c-0025_ash-male".
    by_dex = {r["dex"]: r for r in rows}
    costumes, unnamed = [], []
    costume_data = load("costumes.json")
    for dex, full, image in costume_data["costumes"]:
        sp = by_dex[dex]
        region = "Galar" if "(Galar)" in full else None
        label = full.replace(" (Galar)", "")
        if sp["name"] in label:
            label = " ".join(label.replace(sp["name"], " ").split())
        else:
            unnamed.append(full)
        costumes.append({
            "key": f"c-{image}", "dex": dex, "label": label, "image": image,
            "region": region, "gen": 8 if region else sp["gen"],
        })

    # Costumes absents de godex, relevés sur margxt.fr : image complète (normale et -shiny).
    for dex, label, key, image in costume_data.get("margxt", []):
        region = "Paldea" if "(Paldea)" in label else None
        costumes.append({
            "key": f"c-{key}", "dex": dex, "label": label.replace(" (Paldea)", ""), "imageUrl": image,
            "region": region, "gen": 9 if region else by_dex[dex]["gen"],
        })
    # Par numéro, puis par nom de tenue dans l'ordre alphabétique français :
    # accents et majuscules ignorés ("Été" se range avec les E, pas après le Z).
    def alpha(label):
        flat = unicodedata.normalize("NFD", label)
        return "".join(ch for ch in flat if not unicodedata.combining(ch)).casefold()
    costumes.sort(key=lambda c: (c["dex"], alpha(c["label"]), c["label"], c["key"]))
    # Image GO Hub du costume quand elle a été retrouvée (data/gohub-images.json, "costumes").
    for c in costumes:
        v = gimg.get("costumes", {}).get(c["key"])
        if v:
            c.update({"goIcon": v[5:]} if v.startswith("icon:") else {"goHub": v[6:]})
        if c["key"] in gimg.get("costumesNoShiny", []):
            c["shiny"] = False

    # Obscurs forme par forme (data/shadow.json) : Rattata d'Alola, Giratina Forme Alternative…
    for item in (*forms, *variants):
        if item["form"] in ("regional", "variant"):
            item["shadow"] = item["key"] in shadow_forms and item.get("released", True) is not False
    unknown = shadow_forms - {i["key"] for i in (*forms, *variants)}
    if unknown:
        raise SystemExit(f"data/shadow.json : formes inconnues {sorted(unknown)}")

    lines = [
        "// Fichier généré par scripts/build_pokedex.py, ne pas éditer à la main.",
        f"// Disponibilités Pokémon GO : Pokémon GO Hub, extrait le {snap['extractedAt']}. Noms et types : PokeAPI.",
        "export const TYPE_LABELS = " + json.dumps(TYPES_FR, ensure_ascii=False) + ";",
        "export const SPECIES = [",
        *("  " + json.dumps(r, ensure_ascii=False) + "," for r in rows),
        "];",
        "export const FORMS = [",
        *("  " + json.dumps(f, ensure_ascii=False) + "," for f in forms),
        "];",
        "export const VARIANTS = [",
        *("  " + json.dumps(v, ensure_ascii=False) + "," for v in variants),
        "];",
        "export const COSTUMES = [",
        *("  " + json.dumps(c, ensure_ascii=False) + "," for c in costumes),
        "];",
    ]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"OK : {len(rows)} espèces ({sum(r['released'] for r in rows)} sorties), "
          f"{len(forms)} formes, {sum(r['shadow'] for r in rows)} obscurs, "
          f"{sum(1 for r in rows if r['exclusive'] and r['released'])} exclusivités régionales sorties "
          f"-> {OUT.relative_to(ROOT)}", file=sys.stderr)
    unreleased = [r["name"] for r in rows if r["exclusive"] and not r["released"]]
    if unreleased:
        print("Exclusivités régionales pas encore sorties (ignorées) : " + ", ".join(unreleased), file=sys.stderr)
    print(f"{len(variants)} variantes de forme (dont {sum(1 for v in snap.get('fusion', []))} fusions), "
          f"{sum(1 for f in forms if f['form'] in ('mega', 'gmax') and not f['released'])} Méga/Gigamax pas encore sorties", file=sys.stderr)
    print(f"{len(costumes)} costumes (godex.site + {len(costume_data.get('margxt', []))} margxt.fr)", file=sys.stderr)
    if unnamed:
        print("Costumes dont le nom d'espèce diffère de PokeAPI (nom complet gardé) : " + ", ".join(unnamed), file=sys.stderr)
    print(f"{added_forms} autres formes ajoutées depuis GO Hub (data/gohub-forms.json)", file=sys.stderr)
    if missing_variants:
        print("Variantes introuvables sur PokeAPI : " + ", ".join(missing_variants), file=sys.stderr)
    if missing_sprites:
        print("Sprite de forme introuvable sur PokeAPI (sprite de base utilisé) : " + ", ".join(missing_sprites), file=sys.stderr)


if __name__ == "__main__":
    main()
