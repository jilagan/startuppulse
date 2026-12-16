"""Convert db_list as_file exports (one JSON object per line) into the static site's data files.
Usage: python3 -I export.py OUT_DIR col1=file1 col2=file2 ...
Writes OUT_DIR/<col>.json as {id: data} plus OUT_DIR/manifest.json."""
import json, sys, os, re, datetime
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
DROP = {"log": {"by"},           # claude.ai user ids of editors: private
        "people": {"linkedin", "email", "phone", "mobile", "personal_email"}}  # Data Privacy Act: public business roles only
UID = re.compile(r"^user_[A-Za-z0-9]+$")
def scrub(v):
    if isinstance(v, dict): return {k: scrub(x) for k, x in v.items()}
    if isinstance(v, list): return [scrub(x) for x in v]
    if isinstance(v, str) and UID.match(v): return None
    return v
man = {"exported_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
       "source": "StartupPulse live artifact 67d53ad8-71d6-4d7a-bbcf-4f0d121d0722", "collections": {}}
for arg in sys.argv[2:]:
    col, path = arg.split("=", 1); docs = {}; newest = ""
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line: continue
        o = json.loads(line); d = o.get("data") or {}
        for k in DROP.get(col, ()): d.pop(k, None)
        if col == "meta" and o["id"] != "import": continue
        docs[o["id"]] = scrub(d); newest = max(newest, o.get("updatedAt") or "")
    json.dump(docs, open(f"{out}/{col}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
    man["collections"][col] = {"count": len(docs), "last_updated": newest}
json.dump(man, open(f"{out}/manifest.json", "w"), indent=1)
print(json.dumps(man, indent=1))
