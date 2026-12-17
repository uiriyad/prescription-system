"""Turn the downloaded DGDA concepts into the compact medicine list the app ships with.
Usage: python3 scripts/dgda/build.py concepts.json apps/server/data/dgda-medicines.json.gz

Generic names are normalised for allergy matching: salt words are dropped
("Metformin Hydrochloride" -> "Metformin", "Diclofenac Sodium" -> "Diclofenac"),
so an allergy to a generic matches every brand and salt of it. Combination products
keep a list of their single generics so an allergy to any ingredient is caught.
Veterinary products and raw materials are left out."""
import gzip, json, re, sys
from datetime import date

SALTS = {"hydrochloride", "hcl", "dihydrochloride", "trihydrate", "monohydrate", "dihydrate", "hemihydrate", "sesquihydrate",
         "maleate", "besylate", "besilate", "mesylate", "mesilate", "succinate", "tartrate", "bitartrate", "fumarate",
         "hydrobromide", "medoxomil", "axetil", "dipropionate", "propionate", "furoate", "tromethamine", "sodium",
         "potassium", "calcium", "magnesium", "disodium", "monosodium", "anhydrous", "usp", "bp"}
KEEP_FIRST = {"sodium", "potassium", "calcium", "magnesium", "zinc", "ferrous", "ferric", "iron"}
SKIP_FORMS = {"raw materials", "bolus", "water soluble powder", "premix", "feed premix", "feed additive"}

def norm_single(name: str) -> str:
    n = re.sub(r"\(.*?\)", "", name).strip()
    n = re.sub(r"\s+", " ", n)
    words = n.split(" ")
    while len(words) > 1 and words[-1].lower().strip(".,") in SALTS and words[0].lower() not in KEEP_FIRST:
        words.pop()
    out = " ".join(words).strip(" ,.")
    return out[:1].upper() + out[1:] if out else name.strip()

def main(src, dst):
    concepts = json.load(open(src))
    generics = {}   # key -> [name, components]
    meds = []
    skipped = 0
    for c in concepts:
        if c["concept_class"] != "Drug" or c.get("retired"):
            continue
        e = c["extras"]
        form = (e.get("dosage_form") or "").strip()
        company = (e.get("company") or "").split(",")[0].strip()
        if form.lower() in SKIP_FORMS or re.search(r"animal health|veterinary|\bvet\b|agrovet", company, re.I):
            skipped += 1
            continue
        raw = e.get("generic_content_raw") or ""
        parts = re.split(r"\s{2,}", raw.strip(), maxsplit=1)
        gtext, strength = parts[0].strip(), (parts[1].strip() if len(parts) > 1 else "")
        singles = sorted({norm_single(p) for p in re.split(r"\s\+\s", gtext) if p.strip()})
        for s in singles:
            generics.setdefault(s.lower(), [s, []])
        key = " + ".join(singles)
        if len(singles) > 1:
            generics.setdefault(key.lower(), [key, [s.lower() for s in singles]])
        meds.append([c["id"], e.get("dar_number") or "", (e.get("trade_name") or c["display_name"]).strip(), form, company, key.lower(), strength, gtext])
    data = {
        "source": "DGDA registered drug products, via the DGHS national terminology server (tr.ocl.dghs.gov.bd, source MoHFW/DGDA-Drugs)",
        "retrieved": date.today().isoformat(),
        "generics": [[k, v[0], v[1]] for k, v in sorted(generics.items())],
        "medicineFields": ["code", "darNumber", "brandName", "form", "manufacturer", "genericKey", "strength", "genericText"],
        "medicines": meds,
    }
    with gzip.open(dst, "wt", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(meds)} medicines, {len(generics)} generics, {skipped} skipped (veterinary/raw)")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
