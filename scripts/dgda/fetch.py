"""Download every DGDA-registered drug product from the national terminology server (DGHS OCL).
Source: https://tr.ocl.dghs.gov.bd/api/orgs/MoHFW/sources/DGDA-Drugs/ (public read access).
Registration data owned by DGDA, Government of Bangladesh; curated by DGHS.
Usage: python3 scripts/dgda/fetch.py /tmp/concepts.json"""
import json, urllib.request, time, sys
base="https://tr.ocl.dghs.gov.bd/api/orgs/MoHFW/sources/DGDA-Drugs/concepts/?limit=1000&verbose=true&page="
out=[]; page=1
while True:
    for attempt in range(4):
        try:
            with urllib.request.urlopen(base+str(page), timeout=120) as r: data=json.load(r); break
        except Exception as e:
            print("retry",page,e,flush=True); time.sleep(5)
    else: sys.exit(1)
    if not data: break
    out+= [{k:c[k] for k in ("id","concept_class","display_name","retired","extras")} for c in data]
    print(page,len(out),flush=True); page+=1
    if len(data)<1000: break
json.dump(out,open(sys.argv[1] if len(sys.argv)>1 else "concepts.json","w"))
print("done",len(out))
