import os, json, urllib.request, urllib.error

TOK = os.environ["TEABLE_APP_TOKEN"]  # set via env, never hardcoded
U = "https://app.teable.ai"
MTM = "tblAZ3kiy9z5nZammqU"
GLT = open('/tmp/glt_id.txt').read().strip()

def get(path):
    req = urllib.request.Request(f"{U}{path}", headers={"Authorization": f"Bearer {TOK}"})
    return json.load(urllib.request.urlopen(req, timeout=60))

def post(table, records):
    req = urllib.request.Request(f"{U}/api/table/{table}/record", data=json.dumps({"fieldKeyType": "name", "records": records}).encode(),
                                 method="POST", headers={"Authorization": f"Bearer {TOK}", "Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=90))
    except urllib.error.HTTPError as e:
        return {"__err": e.code, "__msg": e.read().decode()[:300]}

# Read all 937 tools from Mission Tool Map, copy into GRIDLOCK Tools
inserted = 0
sk = 0
buffer = []
while True:
    d = get(f"{'/api/table/'}{MTM}/record?take=200&skip={sk}&fieldKeyType=name")
    recs = d.get('records', [])
    if not recs:
        break
    for r in recs:
        f = r['fields']
        buffer.append({"fields": {
            "Tool Name": str(f.get('Tool Name', '') or ''),
            "Provider": str(f.get('Provider', '') or ''),
            "Functional Capabilities": str(f.get('Functional Capabilities', '') or ''),
            "Effect": str(f.get('Effect', '') or ''),
            "Agent IDs": str(f.get('Agent IDs', '') or ''),
            "Abstract MCP Category": str(f.get('Abstract_MCP_Category', '') or ''),
            "Tool Key": str(f.get('Tool Key', '') or ''),
        }})
    sk += len(recs)
    if len(recs) < 200:
        break

# insert in batches of 200
for i in range(0, len(buffer), 200):
    chunk = buffer[i:i+200]
    w = post(GLT, chunk)
    if isinstance(w, dict) and "__err" in w:
        print("insert error at", i, w["__err"], w.get("__msg", "")[:200])
        break
    inserted += len(w.get('records', [])) if isinstance(w, dict) else len(w)

print("copied tools into GRIDLOCK Tools:", inserted, "of", len(buffer))
