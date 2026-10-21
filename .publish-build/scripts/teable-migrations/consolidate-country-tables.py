import os, json, urllib.request, urllib.error, time, re, pickle, sys

TOK = os.environ["TEABLE_APP_TOKEN"]  # set via env, never hardcoded
U = "https://app.teable.ai"
B = "bsefETWqluitbiLBUXL"
LOG = "/tmp/migrate.log"
FAMS = ["Doctrinal References", "Official Sources", "Information Environment"]
PRE = {"Doctrinal References": "DR", "Official Sources": "OS", "Information Environment": "IE"}
RECTYPE = {"Doctrinal References": "Doctrinal Reference", "Official Sources": "Official Source", "Information Environment": "Information Environment"}
NAME_FIELD = {"Doctrinal References": "Document Title", "Official Sources": "Official Entity Name", "Information Environment": "Metric_Key"}
URL_FIELD = {"Doctrinal References": "Reference URL / Source Link", "Official Sources": "Verified URL", "Information Environment": "Source_URL"}
# source fields that go to SHARED wide fields (not prefixed)
SHARED_MAP = {
    "Doctrinal References": {"Document Title": "Record Name", "Reference URL / Source Link": "Source / Reference URL", "Research Notes": "Notes"},
    "Official Sources": {"Official Entity Name": "Record Name", "Verified URL": "Source / Reference URL", "Country / Organization": "Country / Organization", "Notes": "Notes"},
    "Information Environment": {"Metric_Key": "Record Name", "Source_URL": "Source / Reference URL", "Country_Name": "Country / Organization", "Review_Notes": "Notes"},
}

allf = pickle.load(open('/tmp/allfields.pkl', 'rb'))

def log(m):
    with open(LOG, "a") as f: f.write(m + "\n")
    print(m, flush=True)

def api(method, path, body=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{U}{path}", data=data, method=method, headers={"Authorization": f"Bearer {TOK}", "Content-Type": "application/json"})
    for attempt in range(4):
        try:
            return json.load(urllib.request.urlopen(req, timeout=timeout))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(10); continue
            return {"__err": e.code, "__msg": e.read().decode()[:200]}
        except Exception as ex:
            if attempt < 3:
                time.sleep(3); continue
            return {"__ex": str(ex)}
    return {"__err": "retries"}

def delete_table(tid):
    req = urllib.request.Request(f"{U}/api/base/{B}/table/{tid}", method="DELETE", headers={"Authorization": f"Bearer {TOK}"})
    try:
        urllib.request.urlopen(req, timeout=30); return True
    except urllib.error.HTTPError as e:
        log(f"    DELETE ERR {e.code}"); return False

def rowcount(tid):
    r = api("GET", f"/api/table/{tid}/aggregation/row-count")
    return r.get("rowCount", -1) if isinstance(r, dict) else -1

def all_rows(tid):
    rows = []; sk = 0
    while True:
        d = api("GET", f"/api/table/{tid}/record?take=200&skip={sk}&fieldKeyType=name")
        recs = d.get("records", []) if isinstance(d, dict) else []
        if not recs: break
        rows.extend(recs); sk += len(recs)
        if len(recs) < 200: break
    return rows

# Build the wide schema DYNAMICALLY from actual fields. Every non-shared source field -> prefixed longText col.
def wide_fields():
    fields = [
        {"name": "Record Type", "type": "singleLineText"},
        {"name": "Record Name", "type": "singleLineText"},
        {"name": "Country / Organization", "type": "singleLineText"},
        {"name": "Source / Reference URL", "type": "longText"},
        {"name": "Notes", "type": "longText"},
    ]
    seen = set(f["name"] for f in fields)
    for fam in FAMS:
        pre = PRE[fam]
        for src in allf[fam]:
            if src in SHARED_MAP[fam]:
                continue  # goes to a shared field
            wn = f"{pre}_{src}"
            if wn not in seen:
                fields.append({"name": wn, "type": "longText"})
                seen.add(wn)
    # OSR section (for later population)
    for c in ["Repo Type", "Coverage Focus", "Language", "Access Method", "Update Cadence", "Reliability Note", "Enabled", "Last Checked"]:
        fields.append({"name": f"OSR_{c}", "type": "longText"})
    return fields

WIDE_NAMES = set(f["name"] for f in wide_fields())

def to_wide_row(fam, sf, entity):
    pre = PRE[fam]
    out = {"Record Type": RECTYPE[fam], "Country / Organization": entity}
    for k, v in sf.items():
        if v is None:
            continue
        sval = v if isinstance(v, str) else (json.dumps(v) if isinstance(v, (list, dict)) else str(v))
        if k in SHARED_MAP[fam]:
            dest = SHARED_MAP[fam][k]
            # don't overwrite country with blank; keep first non-empty
            if dest == "Country / Organization" and not sval:
                continue
            out[dest] = sval
        else:
            wn = f"{pre}_{k}"
            if wn in WIDE_NAMES:
                out[wn] = sval
            # else silently drop (shouldn't happen — schema built from these fields)
    out.setdefault("Country / Organization", entity)
    return out

def main(limit=None, only=None):
    tables = api("GET", f"/api/base/{B}/table")
    byname = {t["name"]: t["id"] for t in tables}
    ents = set()
    for t in tables:
        for fam in FAMS:
            m = re.match(rf"^(.*?) — {re.escape(fam)}$", t["name"])
            if m: ents.add(m.group(1))
    ents = sorted(ents)
    if only: ents = [e for e in ents if e in only]
    done = set(t["name"][:-len(" — Country File")] for t in tables if t["name"].endswith(" — Country File"))
    log(f"=== MIGRATION: {len(ents)} entities to consider, {len(done)} already done, {time.strftime('%H:%M:%S')} ===")
    migrated = 0; mismatches = []
    for i, ent in enumerate(ents):
        if ent in done: continue
        srcs = [(fam, byname.get(f"{ent} — {fam}")) for fam in FAMS]
        srcs = [(f, t) for f, t in srcs if t]
        if not srcs: continue
        total_expected = 0
        for fam, tid in srcs:
            rc = rowcount(tid)
            total_expected += rc if rc > 0 else 0
        cf = api("POST", f"/api/base/{B}/table", {"name": f"{ent} — Country File", "description": f"Consolidated country file for {ent}: Doctrinal References, Official Sources, Information Environment (+ Open Source Repositories). Group by 'Record Type'.", "fields": wide_fields()})
        if not isinstance(cf, dict) or "id" not in cf:
            log(f"[{i}] {ent}: CREATE FAILED {cf} — STOPPING (table cap?). migrated={migrated}")
            break
        cfid = cf["id"]
        copied = 0; err = False
        for fam, tid in srcs:
            rows = all_rows(tid)
            wide = [{"fields": to_wide_row(fam, r["fields"], ent)} for r in rows]
            for j in range(0, len(wide), 200):
                chunk = wide[j:j+200]
                if not chunk: continue
                w = api("POST", f"/api/table/{cfid}/record", {"fieldKeyType": "name", "records": chunk})
                if isinstance(w, dict) and ("__err" in w or "__ex" in w):
                    log(f"[{i}] {ent}: COPY ERR {fam} {w}")
                    err = True; break
                copied += len(w.get("records", [])) if isinstance(w, dict) else 0
            if err: break
        got = rowcount(cfid)
        if err or got != total_expected:
            log(f"[{i}] {ent}: MISMATCH expected={total_expected} got={got} — SOURCES KEPT, CF left for review")
            mismatches.append(ent); continue
        for fam, tid in srcs:
            delete_table(tid)
        migrated += 1
        if migrated % 10 == 0:
            log(f"  ...migrated {migrated} (last: {ent})")
        time.sleep(0.05)
    log(f"=== DONE pass: migrated={migrated} mismatches={len(mismatches)} {mismatches[:10]} {time.strftime('%H:%M:%S')} ===")

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "test"
    if mode == "test":
        main(only={"Afghanistan", "Tuvalu", "Andorra"})
    else:
        main()
