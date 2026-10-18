import os, json, urllib.request, urllib.error

TOK = os.environ["TEABLE_APP_TOKEN"]  # set via env, never hardcoded
U = "https://app.teable.ai"
GLA = open('/tmp/gla_id.txt').read().strip()

# Base LLM + Primary API (baseline slot 2) from AGENT_ORCHESTRATION. slot1 = Teable Base API for all.
BRAIN = {'a1':'Claude (anthropic)','a2':'Claude (anthropic)','a3':'Grok (xai)','a4':'Grok (xai)','a5':'Grok (xai)',
 'a6':'Gemini (google)','a7':'Claude (anthropic)','a8':'Gemini (google)','a9':'Gemini (google)','a10':'Claude (anthropic)',
 'a11':'Claude (anthropic)','a12':'Gemini (google)'}
# Primary API = the second baseline slot (slot 1 is always the Teable Base API); empty slots noted.
PRIMARY = {'a1':'Tavily (tavily-mcp)','a2':'Tavily (tavily-mcp)','a3':'Retriever (rtrvr-mcp)','a4':'ScrapeCreators (scrapecreators-mcp)',
 'a5':'Keenable (keenable-mcp)','a6':'GovInfo (govinfo-mcp)','a7':'Tracetify (tracetify-mcp)','a8':'MiroMiro (miromiro-mcp)',
 'a9':'Tavily (tavily-mcp)','a10':'Tavily (tavily-mcp)','a11':'GovInfo (govinfo-mcp)','a12':'Tavily (tavily-mcp)'}
LANE = {'a1':'Mission Conductor','a2':'Planning','a3':'Public Page Collection (Browser Collector)','a4':'Public Social Monitoring (Signal Monitor)',
 'a5':'Entity Discovery','a6':'Validation','a7':'Entity and Record Research','a8':'Artifact Extraction',
 'a9':'Local Context','a10':'Technical Analysis','a11':'QA/QC','a12':'Sentiment'}
USE = {
 'a1':'Final decision maker. Owns the baseline, activates collectors when their medium is in the mission, reviews the QA package, keeps dynamic reporting current. FULL Teable purview.',
 'a2':'First agent configured; drafts the plan (decomposition, sequencing, dependencies, stopping conditions). Recommends which analytic agents the mission needs.',
 'a3':'Collect public pages and news for sources only; hand each new source to a replica. Covers News, Documents, Images.',
 'a4':'Monitor public social platforms for signals only; recurrence substantiates evidence. Covers Social Media.',
 'a5':'Discover entity sources; identity needs evidence beyond co-occurrence. Covers Corporate, Social Media.',
 'a6':'Validate collected evidence: source accuracy, relevance, scope, confidence. Does not search.',
 'a7':'Research records for sources: Government, Corporate, Academic, News. Preserve unresolved identity conflicts.',
 'a8':'Extract requested images, video, audio, code, text, dates, quotations from the original source. Image/video/audio understanding.',
 'a9':'Local/regional reasoning: language, norms, customs for the mission locality. Does not search.',
 'a10':'Technical analysis vs WEG baseline: distinguish claimed/documented/tested/observed capability. Does not search.',
 'a11':'QA/QC: consolidate, independently review against requirements, package the deliverable, hand to the Conductor.',
 'a12':'Sentiment: sample, population, duplication, coordination. Volume is not consensus. Does not search.',
}
# Functional capabilities per agent (from focus/features)
FUNC = {
 'a1':'Orchestration, selective activation, synthesis, release','a2':'Planning, sequencing, dependency mapping',
 'a3':'News/page collection, Document parsing, Image understanding, Source discovery, Visual evidence',
 'a4':'Social monitoring, Signal detection, Source discovery',
 'a5':'Source/entity discovery, Entity attribution, Corporate/registry research, Social monitoring',
 'a6':'Validation & reliability','a7':'Government research, Corporate/registry research, Academic retrieval, News collection, Entity attribution, Validation',
 'a8':'Image understanding, Video transcription, Audio transcription, Document parsing, Temporal analysis, Visual evidence',
 'a9':'Local/regional reasoning, Sentiment & bias, News/Government collection',
 'a10':'Technical risk analysis, Entity attribution, Academic/Corporate research',
 'a11':'Validation & reliability (QA)','a12':'Sentiment & bias, Social/News monitoring',
}
TABLES = {
 'a1':'FULL PURVIEW: all tables incl. Mission Tool Map, GRIDLOCK, Agent Contracts, all country/PMESII/doctrinal references.',
 'a2':'Agent Contracts, GRIDLOCK, Mission Tool Map (planning reference).','a3':'Command Source Reference, Collected Source Material.',
 'a4':'Command Source Reference, Combatant Media, Rival Ads Media.','a5':'Command Source Reference, Collected Source Material.',
 'a6':'Doctrinal Reference Directory, Collected Source Material.','a7':'Command Source Reference, Doctrinal Reference Directory, Country PMESII.',
 'a8':'Collected Source Material.','a9':'EVERY <Country> — Doctrinal References table, Doctrinal Country Index, Country PMESII. NOT the Mission Tool Map (out of purview).',
 'a10':'Doctrinal Reference Directory, WEG baseline references, Country PMESII.','a11':'Doctrinal Reference Directory (QA reference).',
 'a12':'Combatant Media, Rival Ads Media.',
}
agent_tools = json.load(open('/tmp/claude-0/-home-claude/28ab22c6-bf53-57b5-88ad-b8ba10f877c9/scratchpad/agent_tools.json'))

records = []
for a in ['a1','a2','a3','a4','a5','a6','a7','a8','a9','a10','a11','a12']:
    tools = agent_tools.get(a, [])
    tool_seed = "[SEED from Mission Tool Map — REFRESH in Teable] " + (", ".join(tools[:40]) + (" …(+more)" if len(tools) > 40 else "") if tools else "None currently mapped")
    records.append({"fields": {
        "Agent ID": a, "Lane": LANE[a], "Use Case / Capabilities": USE[a],
        "Functional Capabilities": FUNC[a], "Base LLM": BRAIN[a], "Primary API": PRIMARY[a],
        "Allowed Tools": tool_seed, "Allowed Tables": TABLES[a],
    }})

req = urllib.request.Request(f"{U}/api/table/{GLA}/record", data=json.dumps({"fieldKeyType": "name", "records": records}).encode(),
                             method="POST", headers={"Authorization": f"Bearer {TOK}", "Content-Type": "application/json"})
try:
    resp = json.load(urllib.request.urlopen(req, timeout=60))
    print("Inserted agent rows:", len(resp.get('records', [])))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode()[:400])
