#!/usr/bin/env python3
"""Normalize, deduplicate, score, and visualize public prospect candidates."""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

TRACKING = {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid", "mc_cid", "mc_eid"}
SIGNALS = ("missed call", "missed calls", "no answer", "unanswered", "after-hours", "after hours", "emergency", "urgent", "slow response", "need help", "hiring", "dispatcher", "receptionist", "book now", "call now")
FIT = ("plumbing", "plumber", "drain", "hvac", "contractor", "service company", "residential", "commercial", "emergency")


def clean(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def key_text(value: object) -> str:
    return re.sub(r"[^a-z0-9]+", " ", clean(value).lower()).strip()


def normalize_url(value: object) -> str:
    raw = clean(value)
    if not raw:
        return ""
    if not re.match(r"^https?://", raw, re.I):
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
        host = parts.netloc.lower().split("@")[-1]
        host = host[4:] if host.startswith("www.") else host
        query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k.lower() not in TRACKING]
        return urlunsplit(("https", host, parts.path.rstrip("/") or "/", urlencode(query), ""))
    except ValueError:
        return raw


def domain(url: str) -> str:
    try:
        return urlsplit(url).netloc.lower().removeprefix("www.")
    except ValueError:
        return ""


def load_rows(path: Path) -> list[dict]:
    if str(path) == "-":
        data = json.loads(sys.stdin.read())
    elif path.suffix.lower() == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            return list(csv.DictReader(handle))
    else:
        with path.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
    if isinstance(data, dict):
        data = data.get("candidates", data.get("leads", []))
    if not isinstance(data, list):
        raise ValueError("Input must be a JSON array, CSV, or an object with candidates/leads.")
    return data


def normalize_row(raw: dict, offer: str) -> dict:
    name = clean(raw.get("name") or raw.get("company") or raw.get("business"))
    location = clean(raw.get("location") or raw.get("city") or raw.get("region"))
    category = clean(raw.get("category") or raw.get("service") or raw.get("industry"))
    evidence = clean(raw.get("evidence") or raw.get("signal") or raw.get("reason") or raw.get("notes"))
    source_url = normalize_url(raw.get("source_url") or raw.get("evidence_url") or raw.get("url"))
    business_url = normalize_url(raw.get("business_url") or raw.get("website") or raw.get("company_url"))
    contact_url = normalize_url(raw.get("contact_url"))
    source_type = clean(raw.get("source_type") or raw.get("feed") or raw.get("source") or "public web")
    source_backend = clean(raw.get("source_backend") or raw.get("backend") or "host web search")
    search_query = clean(raw.get("search_query") or raw.get("query"))
    evidence_excerpt = clean(raw.get("evidence_excerpt") or raw.get("excerpt") or evidence[:240])
    combined = key_text(" ".join((offer, category, evidence, clean(raw.get("notes")))))
    signal_hits = [term for term in SIGNALS if term in combined]
    fit_hits = [term for term in FIT if term in combined]
    fit_score = min(30, (10 if category else 3) + len(fit_hits) * 4 + (5 if location else 0))
    intent_score = min(35, len(signal_hits) * 7)
    evidence_score = (15 if source_url else 0) + (5 if evidence else 0) + (5 if clean(raw.get("observed_at") or raw.get("date")) else 0)
    reachability_score = (10 if business_url else 0) + (5 if contact_url else 0)
    total = min(100, fit_score + intent_score + evidence_score + reachability_score)
    verification = "verified" if business_url and source_url and evidence else "review" if source_url else "needs_verification"
    trigger = f"Observed public signal: {evidence}" if evidence else "No explicit trigger captured; verify before outreach."
    if evidence and source_url:
        opening_line = f"Draft: I noticed {evidence[:180].rstrip('.')} on your public {source_type}. Is {category or 'this area'} something you are actively improving?"
    else:
        opening_line = "Draft: Verify the public signal before writing a personalized message."
    contact_route = "contact page" if contact_url else "business website" if business_url else "source page"
    return {
        "name": name, "location": location, "category": category, "source_type": source_type,
        "source_backend": source_backend, "search_query": search_query, "evidence_excerpt": evidence_excerpt,
        "source_url": source_url, "business_url": business_url, "contact_url": contact_url,
        "contact_route": contact_route, "evidence": evidence, "trigger": trigger,
        "opening_line": opening_line, "observed_at": clean(raw.get("observed_at") or raw.get("date") or date.today().isoformat()),
        "notes": clean(raw.get("notes")), "tags": sorted(set(signal_hits + fit_hits)),
        "fit_score": fit_score, "intent_score": intent_score, "evidence_score": evidence_score,
        "reachability_score": reachability_score, "total_score": total,
        "priority": "A" if total >= 70 else "B" if total >= 45 else "C", "verification": verification,
    }


def dedupe(rows: list[dict]) -> list[dict]:
    merged: dict[str, dict] = {}
    for row in rows:
        if not row["name"]:
            continue
        identity = domain(row["business_url"]) or key_text(row["name"]) + "|" + key_text(row["location"])
        if identity not in merged:
            merged[identity] = row
            continue
        old = merged[identity]
        for field in ("source_url", "business_url", "contact_url", "evidence", "evidence_excerpt", "search_query", "source_backend", "notes", "category", "location"):
            if len(row.get(field, "")) > len(old.get(field, "")):
                old[field] = row[field]
        old["tags"] = sorted(set(old["tags"]) | set(row["tags"]))
        for field in ("fit_score", "intent_score", "evidence_score", "reachability_score", "total_score"):
            old[field] = max(old[field], row[field])
        old["priority"] = "A" if old["total_score"] >= 70 else "B" if old["total_score"] >= 45 else "C"
        if old["business_url"] and old["source_url"] and old["evidence"]:
            old["verification"] = "verified"
        old["contact_route"] = "contact page" if old["contact_url"] else "business website" if old["business_url"] else "source page"
        old["trigger"] = f"Observed public signal: {old['evidence']}" if old["evidence"] else "No explicit trigger captured; verify before outreach."
        old["opening_line"] = f"Draft: I noticed {old['evidence'][:180].rstrip('.')} on your public {old['source_type']}. Is {old['category'] or 'this area'} something you are actively improving?" if old["evidence"] and old["source_url"] else "Draft: Verify the public signal before writing a personalized message."
    return sorted(merged.values(), key=lambda row: (-row["total_score"], row["name"].lower()))


def frontier(leads: list[dict]) -> list[str]:
    locations = [x for x, _ in Counter(r["location"] for r in leads if r["location"]).most_common(3)] or ["next city"]
    categories = [x for x, _ in Counter(r["category"] for r in leads if r["category"]).most_common(3)] or ["buyer category"]
    feeds = ["public review pages", "local directories", "trade association lists", "company websites", "job boards", "communities"]
    return [f"{feed} × {category} × {location}" for feed in feeds[:4] for category in categories[:2] for location in locations[:2]][:12]


def identity(row: dict) -> str:
    return domain(row.get("business_url", "")) or key_text(row.get("name", "")) + "|" + key_text(row.get("location", ""))


def load_registry(path: Path | None) -> list[dict]:
    if not path or not path.exists():
        return []
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if isinstance(data, dict):
        data = data.get("leads", data.get("registry", []))
    return data if isinstance(data, list) else []


def save_registry(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    registry = {identity(row): row for row in rows if row.get("name")}
    path.write_text(json.dumps(list(registry.values()), indent=2, ensure_ascii=False), encoding="utf-8")


def dashboard(report: dict) -> str:
    payload = json.dumps(report, ensure_ascii=False).replace("<", "\\u003c")
    template = r'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ClientFlow</title><style>
:root{--bg:#050608;--surface:#0b0e12;--ink:#e9f0f5;--muted:#7f8b96;--line:#1d252e;--blue:#76a9d4;--violet:#a494d1;--orange:#d99a5e;--green:#91bd81;--shadow:8px 9px 20px rgba(0,0,0,.48),-5px -5px 15px rgba(43,54,64,.08)}*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden}body{background:var(--bg);color:var(--ink);font:13px/1.4 Inter,system-ui,sans-serif}.app{height:100%;position:relative}canvas{width:100%;height:100%;display:block;cursor:grab}canvas:active{cursor:grabbing}.float{position:absolute;background:rgba(11,14,18,.96);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);backdrop-filter:blur(10px)}header{top:18px;left:20px;right:20px;height:54px;display:flex;align-items:center;justify-content:space-between;padding:0 11px 0 16px}.brand b{display:block;letter-spacing:.13em;font-size:12px}.brand span,.meta{color:var(--muted);font-size:10px}.crumb{color:var(--muted);font-size:11px}.crumb b{color:var(--ink)}.actions{display:flex;align-items:center;gap:7px}.quiet,.primary,.chip{padding:8px 10px;border-radius:9px;background:linear-gradient(145deg,#171c23,#090b0e);box-shadow:3px 3px 7px rgba(0,0,0,.42),-3px -3px 7px rgba(57,69,81,.08)}.primary{background:linear-gradient(145deg,#6d9fca,#3f678b);font-weight:700}.search{width:120px;padding:8px 9px;border:0;outline:0;border-radius:8px;background:#07090c;color:var(--ink);box-shadow:inset 2px 2px 5px rgba(0,0,0,.48)}.note{position:absolute;top:91px;left:50%;transform:translateX(-50%);text-align:center;pointer-events:none}.note b{font-size:13px}.note span{display:block;color:var(--muted);font-size:10px;margin-top:2px}.summary{bottom:18px;left:20px;width:245px;padding:14px}.eyebrow{font-size:9px;letter-spacing:.13em;text-transform:uppercase;color:var(--muted);font-weight:800}.summary p{margin:7px 0 12px;font-size:11px}.stats{display:flex;gap:6px;color:var(--muted);font-size:10px}.stat{padding:6px 8px;border-radius:8px;background:#080a0d;box-shadow:inset 2px 2px 5px rgba(0,0,0,.42)}.dock{bottom:18px;left:50%;transform:translateX(-50%);display:flex;gap:3px;padding:6px}.chip{background:transparent;box-shadow:none;color:var(--muted);font-size:10px;padding:7px 9px}.chip.active{background:#18232d;color:var(--blue);box-shadow:inset 2px 2px 5px rgba(0,0,0,.42)}.inspector{right:20px;bottom:18px;width:270px;padding:14px;opacity:0;pointer-events:none;transform:translateY(8px);transition:.18s}.inspector.show{opacity:1;pointer-events:auto;transform:none}.type{font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:var(--blue);font-weight:800}h2{font-size:15px;margin:4px 0 0}.inspector p{color:var(--muted);font-size:11px;margin:9px 0}.facts{display:grid;gap:6px}.fact{display:flex;justify-content:space-between;gap:8px;font-size:10px}.fact span{color:var(--muted)}.fact b{text-align:right}.inspector button{width:100%;margin-top:12px}.tooltip{position:absolute;pointer-events:none;max-width:215px;padding:8px 10px;background:#0f141a;border:1px solid #27333e;border-radius:9px;box-shadow:var(--shadow);opacity:0;transition:.1s}.tooltip.show{opacity:1}.tooltip b{display:block;font-size:11px}.tooltip span{display:block;color:var(--muted);font-size:10px;margin-top:2px}@media(max-width:800px){.crumb,.actions .meta{display:none}.summary{left:12px;bottom:12px}.dock{bottom:12px}.inspector{right:12px;bottom:66px}}
</style></head><body><div class="app"><canvas id="c"></canvas><header class="float"><div class="brand"><b>CLIENTFLOW</b><span>Public-prospect discovery</span></div><div class="crumb"><span>Offer / </span><b id="offer"></b></div><div class="actions"><span class="meta" id="meta"></span><input class="search" id="q" placeholder="Filter…"><button class="quiet" id="reset">Reset</button></div></header><div class="note"><b id="title"></b><span id="sub"></span></div><div class="float summary"><div class="eyebrow">ClientFlow report</div><p id="summaryOffer"></p><div class="stats"><span class="stat" id="leadStat"></span><span class="stat" id="aStat"></span></div></div><nav class="float dock"><button class="chip active" data-stage="locations">Locations</button><button class="chip" data-stage="categories">Categories</button><button class="chip" data-stage="feeds">Feeds</button><button class="chip" data-stage="prospects">Prospects</button></nav><aside class="float inspector" id="ins"><div class="type" id="it">Prospect</div><h2 id="in">Select a node</h2><p id="ic">Click a node to inspect the evidence behind it.</p><div class="facts" id="ifs"></div><button class="primary" id="open">Open source →</button></aside><div class="tooltip" id="tip"></div></div><script>
const report=%%DATA%%,leads=report.leads,canvas=document.getElementById('c'),ctx=canvas.getContext('2d'),colors={root:'#6d9fca',location:'#6d9fca',category:'#a494d1',feed:'#d99a5e',prospect:'#91bd81'},state={stage:'locations',focus:null,query:'',nodes:[],edges:[],zoom:1,px:0,py:0,drag:false,last:null,selected:null};
const titles={locations:['Where can the offer win?','Double-click a zone to zoom in.'],categories:['Which buyer has the pain?','Double-click a category to follow the evidence.'],feeds:['Where does the evidence live?','Double-click a feed to reveal prospects.'],prospects:['Who should you contact first?','Click a prospect to inspect its public signal.']};
 const $=id=>document.getElementById(id), key=(type,id)=>type+':'+id, clean=value=>String(value||'Unknown').trim(), shortFeed=value=>{const v=String(value||'').toLowerCase();if(v.includes('review'))return 'Reviews';if(v.includes('directory'))return 'Directories';if(v.includes('association'))return 'Associations';if(v.includes('job'))return 'Jobs';if(v.includes('reddit')||v.includes('forum')||v.includes('community'))return 'Communities';if(v.includes('website'))return 'Websites';return String(value||'Source').slice(0,18)};
function add(type,id,label,x,y,size,meta={}){state.nodes.push({type,id,label,x,y,size,meta,uid:key(type,id),visible:!state.query||label.toLowerCase().includes(state.query.toLowerCase())})}
function groups(field){const map=new Map();leads.forEach(l=>{const value=clean(l[field]);map.set(value,(map.get(value)||0)+1)});return [...map.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8)}
 function graph(){state.nodes=[];state.edges=[];add('root','offer','YOUR OFFER',.5,.5,26,{});if(state.stage==='locations'){groups('location').forEach((g,i)=>{const angle=i/Math.max(1,groups('location').length)*Math.PI*2-.7;add('location',g[0],g[0],.5+Math.cos(angle)*.32,.5+Math.sin(angle)*.32,10+Math.min(10,g[1]),{count:g[1]});state.edges.push(['root:offer',key('location',g[0])])})}else if(state.stage==='categories'){const loc=state.focus||groups('location')[0]?.[0]||'Unknown';add('location','focus',loc,.14,.5,11,{});[...new Set(leads.filter(l=>clean(l.location)===loc).map(l=>clean(l.category)))].slice(0,8).forEach((category,i)=>{add('category',category,category,.47,.2+i*.2,10,{location:loc,count:leads.filter(l=>clean(l.category)===category).length});state.edges.push(['location:focus',key('category',category)])})}else if(state.stage==='feeds'){const loc=state.focus||groups('location')[0]?.[0]||'Unknown';add('location','focus',loc,.12,.5,11,{});let feedOrdinal=0;[...new Set(leads.filter(l=>clean(l.location)===loc).map(l=>clean(l.category)))].slice(0,5).forEach((category,i)=>{const cid='cat'+i;add('category',cid,category,.34,.2+i*.25,10,{location:loc,category});state.edges.push(['location:focus',key('category',cid)]);[...new Set(leads.filter(l=>clean(l.location)===loc&&clean(l.category)===category).map(l=>clean(l.source_type)))].slice(0,5).forEach((feed,j)=>{const fid=cid+'-'+j,display=shortFeed(feed),x=.64+(feedOrdinal%3)*.16,y=.16+Math.floor(feedOrdinal/3)*.14;add('feed',fid,display,x,y,7,{location:loc,category,feed});feedOrdinal++;state.edges.push([key('category',cid),key('feed',fid)])})})}else{const chosen=leads.filter(l=>!state.focus||clean(l.location)===state.focus).slice(0,32);add('location','focus',state.focus||clean(chosen[0]?.location),.1,.5,10,{});chosen.forEach((lead,i)=>{const x=.72+(i%3)*.09,y=.15+Math.floor(i/3)*.08;add('prospect',String(i),lead.name,x,y,5,{lead});state.edges.push(['location:focus',key('prospect',String(i))])})}}
 function draw(){const w=canvas.clientWidth,h=canvas.clientHeight;ctx.clearRect(0,0,w,h);ctx.fillStyle='#050608';ctx.fillRect(0,0,w,h);ctx.strokeStyle='rgba(38,48,58,.42)';ctx.lineWidth=.5;for(let x=0;x<w;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke()}for(let y=0;y<h;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}const pos=n=>({x:(n.x-.5)*w*state.zoom+w/2+state.px,y:(n.y-.5)*h*state.zoom+h/2+state.py}),map=new Map(state.nodes.map(n=>[n.uid,n]));state.edges.forEach(e=>{const a=map.get(e[0]),b=map.get(e[1]);if(!a||!b||!a.visible||!b.visible)return;const p=pos(a),q=pos(b),mid=(p.x+q.x)/2;ctx.strokeStyle='rgba(109,159,202,.32)';ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.bezierCurveTo(mid,p.y,mid,q.y,q.x,q.y);ctx.stroke()});state.nodes.forEach(n=>{if(!n.visible)return;const p=pos(n),color=colors[n.type];ctx.fillStyle=color;ctx.globalAlpha=.11;ctx.beginPath();ctx.arc(p.x,p.y,n.size+6,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;ctx.beginPath();ctx.arc(p.x,p.y,n.size,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(255,255,255,.4)';ctx.beginPath();ctx.arc(p.x-n.size*.25,p.y-n.size*.3,n.size*.25,0,Math.PI*2);ctx.fill();const showLabel=n.type==='root'||n.type==='location'||n.type==='category'||(n.type==='feed'&&state.stage==='feeds')||(n.type==='prospect'&&n===state.selected);if(showLabel){ctx.fillStyle='#d5e0e8';ctx.font='600 10px system-ui';ctx.textAlign=n.type==='prospect'?'left':'center';ctx.fillText(n.label,n.type==='prospect'?p.x+10:p.x,p.y+n.size+13)}})}
function hit(x,y){let result=null,best=1e9,w=canvas.clientWidth,h=canvas.clientHeight;state.nodes.forEach(n=>{if(!n.visible)return;const p={x:(n.x-.5)*w*state.zoom+w/2+state.px,y:(n.y-.5)*h*state.zoom+h/2+state.py},distance=Math.hypot(p.x-x,p.y-y);if(distance<Math.max(13,n.size+8)&&distance<best){result=n;best=distance}});return result}
 function inspect(n){if(!n)return;state.selected=n;const lead=n.meta.lead||{};$('it').textContent=n.type;$('in').textContent=n.label;$('ic').textContent=lead.trigger||lead.evidence||n.meta.copy||'Traceable public discovery node.';$('ifs').innerHTML=n.type==='prospect'?'<div class="fact"><span>Priority</span><b>'+clean(lead.priority)+'</b></div><div class="fact"><span>Route</span><b>'+clean(lead.contact_route)+'</b></div><div class="fact"><span>Backend</span><b>'+clean(lead.source_backend)+'</b></div><div class="fact"><span>Score</span><b>'+clean(lead.total_score)+'</b></div>':'<div class="fact"><span>Members</span><b>'+clean(n.meta.count)+'</b></div><div class="fact"><span>Next layer</span><b>Double-click</b></div>';$('open').onclick=()=>{if(lead.source_url)window.open(lead.source_url,'_blank','noopener')};$('ins').classList.add('show')}
 function refresh(){graph();$('title').textContent=titles[state.stage][0];$('sub').textContent=titles[state.stage][1];$('offer').textContent=report.offer||'Offer not supplied';$('summaryOffer').textContent=report.offer||'ClientFlow report';$('meta').textContent=(report.summary.new_leads||report.summary.deduped)+' fresh';$('leadStat').textContent=(report.summary.emitted||report.summary.deduped)+' leads';$('aStat').textContent=report.summary.priority_a+' priority A';document.querySelectorAll('.chip').forEach(b=>b.classList.toggle('active',b.dataset.stage===state.stage));draw()}
function drill(n){if(!n||n.type==='root')return;if(n.type==='location'){state.focus=n.id;state.stage='categories'}else if(n.type==='category'){state.focus=n.meta.location;state.stage='feeds'}else if(n.type==='feed'){state.focus=n.meta.location;state.stage='prospects'}refresh();inspect(state.nodes[0])}
const dpr=Math.min(1.25,window.devicePixelRatio||1);canvas.width=canvas.clientWidth*dpr;canvas.height=canvas.clientHeight*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);window.addEventListener('resize',()=>{canvas.width=canvas.clientWidth*dpr;canvas.height=canvas.clientHeight*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);draw()});canvas.addEventListener('pointermove',event=>{const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top;if(state.drag&&state.last){state.px+=x-state.last.x;state.py+=y-state.last.y;draw()}state.last={x,y};const n=hit(x,y);if(n){$('tip').innerHTML='<b>'+n.label+'</b><span>Click to inspect · double-click to drill</span>';$('tip').style.left=x+15+'px';$('tip').style.top=y+14+'px';$('tip').classList.add('show')}else $('tip').classList.remove('show')});canvas.addEventListener('pointerdown',event=>{state.drag=true;canvas.setPointerCapture(event.pointerId)});canvas.addEventListener('pointerup',event=>{state.drag=false;const r=canvas.getBoundingClientRect(),n=hit(event.clientX-r.left,event.clientY-r.top);if(n)inspect(n)});canvas.addEventListener('dblclick',event=>{const r=canvas.getBoundingClientRect(),n=hit(event.clientX-r.left,event.clientY-r.top);if(n)drill(n)});canvas.addEventListener('wheel',event=>{event.preventDefault();state.zoom=Math.max(.7,Math.min(1.4,state.zoom*(event.deltaY>0?.94:1.06)));draw()},{passive:false});document.querySelectorAll('.chip').forEach(button=>button.onclick=()=>{state.stage=button.dataset.stage;refresh()});$('q').oninput=()=>{state.query=$('q').value;refresh()};$('reset').onclick=()=>{state.stage='locations';state.focus=null;state.query='';$('q').value='';state.zoom=1;state.px=0;state.py=0;$('ins').classList.remove('show');refresh()};refresh();
</script></body></html>'''
    return template.replace("%%DATA%%", payload)


def write_csv(path: Path, rows: list[dict]) -> None:
    fields = ["name", "location", "category", "source_type", "source_backend", "search_query", "source_url", "business_url", "contact_url", "contact_route", "evidence", "evidence_excerpt", "trigger", "opening_line", "observed_at", "notes", "tags", "fit_score", "intent_score", "evidence_score", "reachability_score", "total_score", "priority", "verification"]
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            out = dict(row)
            out["tags"] = ", ".join(out.get("tags", []))
            writer.writerow({field: out.get(field, "") for field in fields})


def main() -> int:
    parser = argparse.ArgumentParser(description="Build a no-repeat, evidence-backed prospect queue for a small startup offer.")
    parser.add_argument("--input", required=True, help="JSON/CSV candidate file, or - for JSON on stdin")
    parser.add_argument("--output", required=True, help="JSON report path")
    parser.add_argument("--html", help="Optional interactive dashboard path")
    parser.add_argument("--csv", help="Optional outreach queue CSV path")
    parser.add_argument("--registry", help="Optional persistent JSON registry used to exclude seen companies")
    parser.add_argument("--limit", type=int, default=25, help="Maximum new leads to emit (default: 25)")
    parser.add_argument("--include-seen", action="store_true", help="Include previously seen leads in the emitted queue")
    parser.add_argument("--offer", default="", help="Offer used to score fit")
    args = parser.parse_args()
    rows = [normalize_row(row, args.offer) for row in load_rows(Path(args.input))]
    discovered = dedupe(rows)
    registry_path = Path(args.registry) if args.registry else None
    registry_rows = load_registry(registry_path)
    seen_keys = {identity(row) for row in registry_rows}
    seen_leads = [row for row in discovered if identity(row) in seen_keys]
    new_leads = [row for row in discovered if identity(row) not in seen_keys]
    emitted = discovered if args.include_seen else new_leads
    emitted = emitted[: max(0, args.limit)]
    if registry_path:
        save_registry(registry_path, dedupe(registry_rows + discovered))
    report = {
        "tool": "ClientFlow", "generated_at": date.today().isoformat(), "offer": clean(args.offer),
        "summary": {"raw": len(rows), "deduped": len(discovered), "new_leads": len(new_leads), "seen_leads": len(seen_leads), "emitted": len(emitted), "registry_total": len(registry_rows) + len(new_leads), "priority_a": sum(r["priority"] == "A" for r in emitted), "priority_b": sum(r["priority"] == "B" for r in emitted), "needs_verification": sum(r["verification"] == "needs_verification" for r in emitted)},
        "location_mix": dict(Counter(r["location"] or "Unknown" for r in emitted)), "source_mix": dict(Counter(r["source_type"] or "public web" for r in emitted)),
        "query_frontier": frontier(emitted or discovered), "leads": emitted,
    }
    output = Path(args.output); output.parent.mkdir(parents=True, exist_ok=True); output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    if args.csv:
        csv_path = Path(args.csv); csv_path.parent.mkdir(parents=True, exist_ok=True); write_csv(csv_path, emitted)
    if args.html:
        html_path = Path(args.html); html_path.parent.mkdir(parents=True, exist_ok=True); html_path.write_text(dashboard(report), encoding="utf-8")
    print(json.dumps(report["summary"], indent=2)); return 0


if __name__ == "__main__":
    raise SystemExit(main())
