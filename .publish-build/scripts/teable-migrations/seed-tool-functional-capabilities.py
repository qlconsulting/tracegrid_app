import os, json, urllib.request, urllib.error, re

TOK = os.environ["TEABLE_APP_TOKEN"]  # set via env, never hardcoded
U = "https://app.teable.ai"
MTM = "tblAZ3kiy9z5nZammqU"

def get(path):
    req = urllib.request.Request(f"{U}{path}", headers={"Authorization": f"Bearer {TOK}"})
    return json.load(urllib.request.urlopen(req, timeout=60))

def patch(body):
    req = urllib.request.Request(f"{U}/api/table/{MTM}/record", data=json.dumps(body).encode(),
                                 method="PATCH", headers={"Authorization": f"Bearer {TOK}", "Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        return {"__err": e.code, "__msg": e.read().decode()[:300]}

KW = [
    (r'\b(image|photo|screenshot|svg|logo|visual|picture|deepfake|gan)\b', 'Image understanding'),
    (r'\b(video|footage|frame|dub|motion)\b', 'Video transcription'),
    (r'\b(audio|podcast|transcri|voice|speech|soundtrack)\b', 'Audio transcription'),
    (r'\b(document|pdf|\bdoc\b|extract text|ocr)\b', 'Document parsing'),
    (r'\b(news|article|headline|outlet|press)\b', 'News/page collection'),
    (r'\b(social|tiktok|instagram|facebook|twitter|reddit|bluesky|threads|youtube|snapchat|pinterest|twitch|post|hashtag|handle)\b', 'Social monitoring'),
    (r'\b(gov|government|regulatory|census)\b', 'Government research'),
    (r'\b(company|corporate|registry|\bsec\b|filing|ownership|kyb|shareholder|\blei\b|incorporat)\b', 'Corporate/registry research'),
    (r'\b(academic|journal|scholar|study)\b', 'Academic retrieval'),
    (r'\b(signal|indicator|monitor|alert|trend|detect)\b', 'Signal detection'),
    (r'\b(attribut|identity|entity|lead|enrich|\bperson\b|profile|whois|domain owner)\b', 'Entity attribution'),
    (r'\b(sentiment|polariz|bias|emotion|opinion)\b', 'Sentiment & bias'),
    (r'\b(region|local|language|translat|\bgeo|country)\b', 'Local/regional reasoning'),
    (r'\b(risk|technical|weg|vulnerab)\b', 'Technical risk analysis'),
    (r'\b(timeline|temporal|\bdate|chronolocat|history)\b', 'Temporal analysis'),
    (r'\b(validat|verif|fact.?check|reliab|credibility|corrobor)\b', 'Validation & reliability'),
    (r'\b(search|discover|\bfind|crawl|scrape|index|retriev|browse)\b', 'Source/entity discovery'),
]

def caps_for(text):
    t = text.lower()
    out = []
    for pat, lab in KW:
        if re.search(pat, t) and lab not in out:
            out.append(lab)
    return out

patched = 0
for sk in range(0, 1200, 150):
    d = get(f"/api/table/{MTM}/record?take=150&skip={sk}&fieldKeyType=name&projection=Tool%20Name&projection=Capability&projection=Functional%20Capabilities")
    recs = d.get('records', []) if isinstance(d, dict) else []
    if not recs:
        break
    todo = [r for r in recs if not str(r['fields'].get('Functional Capabilities') or '').startswith('[SEED]')]
    if not todo:
        continue
    chunk = []
    for r in todo:
        text = str(r['fields'].get('Tool Name', '')) + " " + str(r['fields'].get('Capability', ''))
        found = caps_for(text)
        val = "[SEED] " + (", ".join(found) if found else "General (refine in Teable)")
        chunk.append({"id": r['id'], "fields": {"Functional Capabilities": val}})
    w = patch({"fieldKeyType": "name", "records": chunk})
    if isinstance(w, dict) and "__err" in w:
        print("PATCH error @skip", sk, w["__err"], w.get("__msg", "")[:200])
        break
    patched += len(w.get('records', [])) if isinstance(w, dict) else len(w)

print("patched this run:", patched)

seeded = 0
total = 0
sk = 0
while True:
    d = get(f"/api/table/{MTM}/record?take=400&skip={sk}&fieldKeyType=name&projection=Functional%20Capabilities")
    recs = d.get('records', [])
    if not recs:
        break
    for r in recs:
        total += 1
        if str(r['fields'].get('Functional Capabilities') or '').startswith('[SEED]'):
            seeded += 1
    sk += len(recs)
    if len(recs) < 400:
        break
print("TOTAL seeded:", seeded, "/", total)
