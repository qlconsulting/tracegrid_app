#!/usr/bin/env python3
"""Render a run as something you can actually read.

The dashboard aggregates. This does the opposite: every person, every exchange, because
"what did they actually say" is the first thing anyone wants and counting objections
buries it.

Deliberately spare. Four things and nothing else:

  THE NUMBERS   - opened, replied, converted, objections. Four figures, no chart.
  THE CALL      - the verdict as one word on an amber card, and the one move under it, so
                  the page answers the question before you scroll.
  WHO DID WHAT  - the whole crowd on one screen. Silence is drawn, not omitted, because
                  in cold email it is the most common outcome and the aggregate hides it.
  CONVERSATIONS - each thread in full, warmest first, objections pinned to the step that
                  caused them.

It is styled to match the commercial in marketing/: warm near-black, one amber accent, and
that accent spent only on the verdict, the next move and the trust objections it is usually
about. A page that changes its face between the ad and the product is two products.

The pitch itself is printed once, at the top, rather than repeated under all nine people.
Step 1 goes out verbatim to everyone by design, so showing it nine times is noise; later
steps appear only where the rep actually adapted them.

    python3 threads.py runs/my-run              # writes threads.html next to the run
    python3 threads.py runs/my-run -o out.html

Stdlib only, no external requests, works offline and in a browser.
"""

from __future__ import annotations

import argparse
import html
import json
import math
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from aggregate import GONE, LISTENING, load_run, persona_name, unpack_objection  # noqa: E402

# Colour is used once per row, as a dot. Anything more and the page reads as a dashboard.
# The words come from the run's channel spec, so a cold call says "hung up" rather than
# "unsubscribed" - see references/channels.md.
#
# The palette is the one from the commercial (marketing/crowdflow-commercial.html): warm
# off-white on near-black, one amber that means "this is the thing". Orange is spent on
# the verdict and nothing else, so that when it does appear it still reads as a signal.
COLOURS = {
    "engaged": "#4ade80", "skimming": "#d8b26a", "tuned_out": "#6f6b62",
    "left": "#e0724a", "blocked": "#e5484d",
}


def esc(s: Any) -> str:
    return html.escape(str(s or ""))


def colour(engagement: str) -> str:
    return COLOURS.get(engagement, "#a0a0a0")


def slugify(name: str) -> str:
    return "c-" + "".join(ch.lower() if ch.isalnum() else "-" for ch in name).strip("-")


def sentence(s: str) -> str:
    return s[:1].upper() + s[1:] if s else s


def strongest(evidence: list[str]) -> str:
    """The evidence line with the biggest count in it - the one worth setting in caps.

    `diagnose` appends its notes in the order it happens to test them, so the first is not
    the loudest. "9 of 12 did not believe you" is the line that earns the headline; "1
    deal-killer was about trust" is not, even though it may come first.
    """
    def count(line: str) -> int:
        head = line.split(" ", 1)[0]
        return int(head) if head.isdigit() else 0
    return max(evidence, key=count).rstrip(".")


def undouble(action: str, diag: dict) -> str:
    """Drop the verdict sentence from the action when the card above already carries it.

    `build_headline` writes "This is <headline>. <do>" so the text stands alone in the
    terminal summary. Here the headline is the big word, so repeating it four lines later
    reads like the page forgot what it just said.
    """
    lead = f"This is {diag.get('headline', '')}. "
    return action[len(lead):] if diag.get("headline") and action.startswith(lead) else action


def word_of(report: dict, engagement: str) -> str:
    return ((report.get("channel") or {}).get("states") or {}).get(
        engagement, engagement or "?")


# Cause colours, same set the commercial uses for its objection list. TRUST owns the amber
# because it is the cause the amber verdict is usually about; the rest are cool enough that
# six of them on one map still read as a map rather than a chart.
CAUSE_COLOUR = {
    "TRUST": "#f0972f", "VALUE": "#2dd4bf", "PRICE": "#fb5c72",
    "FIT": "#98a2ff", "INERTIA": "#5ae08d", "CHANNEL": "#3b82f6",
    "OTHER": "#8a857b",
}


def mindmap(report: dict, personas: list[dict]) -> str:
    """A readiness map: which objections are blocking the people who nearly said yes.

    Node position on x is the persona's readiness, or for an objection the mean readiness
    of everyone who raised it. That single choice is what turns the picture from a blob
    into a decision: objections that sit to the right of the winnable line are holding
    back people who were close, and are worth rewriting for. Objections far left are held
    by people who were never buying, and no copy change reaches them.
    """
    clusters = [c for c in report.get("objections", []) if c.get("personas")]
    outcome = {p["persona"]: p for p in report.get("personas", [])}
    order = sorted(outcome.values(), key=lambda r: -r.get("cumulative_score", 0))
    if not clusters or len(order) < 2:
        return ""

    by_name = {str(p.get("name", "")).strip(): p for p in personas}
    nodes, links, index = [], [], {}
    gone = {"left", "blocked"}

    for r in order:
        nm = r["persona"]
        index[nm] = len(nodes)
        eng = str(r.get("engagement", "")).lower()
        ready = int(r.get("purchase_readiness", 0) or 0)
        state = word_of(report, eng)
        nodes.append({
            "id": f"p{len(nodes)}", "kind": "person", "label": nm,
            "sub": f"{state} - readiness {ready}",
            "colour": colour(eng), "hollow": eng == "tuned_out",
            "r": 6.5, "x0": ready, "anchor": slugify(nm),
            "title": f"{nm}. {(by_name.get(nm, {}).get('occupation') or '')}. "
                     f"{state}, readiness {ready}/10.",
        })

    for c in clusters:
        i = len(nodes)
        cause = c.get("cause", "OTHER")
        raisers = [outcome[n] for n in c["personas"] if n in outcome]
        if not raisers:
            continue
        mean_ready = sum(int(r.get("purchase_readiness", 0) or 0)
                         for r in raisers) / len(raisers)
        # Still in play: not gone, and warm enough that answering this could move them.
        blocking = sum(1 for r in raisers
                       if str(r.get("engagement", "")).lower() not in gone
                       and int(r.get("purchase_readiness", 0) or 0) >= 3
                       and not r.get("converted"))
        label = (c.get("theme") or c.get("label", ""))[:28]
        # A dead objection says its cause and nothing else. The shape already says nobody
        # is left in play, and fifteen repetitions of "nobody still in play" down the left
        # margin is the noise that made this map unreadable.
        nodes.append({
            "id": f"t{i}", "kind": "theme", "label": label,
            "sub": f"{cause} - blocking {blocking}" if blocking else cause,
            "colour": CAUSE_COLOUR.get(cause, "#8a857b"),
            "impact": c.get("impact", ""), "blocking": blocking,
            "hollow": not blocking, "wide": c.get("impact") == "KILLER",
            "r": 6 + 2.6 * c["persona_count"], "x0": mean_ready,
            "title": f"{c.get('label', '')} - {c['persona_count']} raised it, "
                     f"{blocking} of them still in play. {cause}, {c.get('impact', '')}.",
        })
        for nm in c["personas"]:
            if nm in index:
                links.append({"s": i, "t": index[nm],
                              "colour": CAUSE_COLOUR.get(cause, "#6b7280")})

    payload = json.dumps({"nodes": nodes, "links": links}, ensure_ascii=False)

    top = sorted((n for n in nodes if n["kind"] == "theme"),
                 key=lambda n: (-n["blocking"], -n["x0"]))
    dead = sum(1 for n in nodes if n["kind"] == "theme" and not n["blocking"])
    lead = ""
    if top and top[0]["blocking"]:
        t = top[0]
        who = ("1 person who is" if t["blocking"] == 1
               else f"{t['blocking']} people who are")
        lead = (f"<p class='mapnote'><b>{esc(t['label'])}</b> is blocking {who} still in "
                "play. That is the objection with the most to gain from a rewrite.</p>")
    elif dead:
        lead = ("<p class='mapnote'>Nothing on this map is blocking anyone still in play. "
                "Every objection here was raised by people who had already gone, so no "
                "rewrite reaches them - the problem is upstream of the copy.</p>")

    seen = []
    for c in clusters:
        cz = c.get("cause", "")
        if cz and cz not in seen:
            seen.append(cz)
    causes = " ".join(
        "<span><i style='background:%s'></i>%s</span>"
        % (CAUSE_COLOUR.get(k, "#8a857b"), esc(k)) for k in seen)
    shapes = ("<span><i class='k-person'></i>a person</span>"
              "<span><i class='k-live'></i>an objection still blocking someone</span>"
              "<span><i class='k-dead'></i>an objection nobody live still holds</span>")

    return f"""<h2>What is blocking the people who nearly said yes</h2>
{lead}<div class='mapwrap'><svg id='map' class='map' role='img'
  aria-label='Objections and people plotted by purchase readiness'></svg></div>
<p class='legend key'>{shapes}</p>
<p class='legend'>{causes}</p>
<p class='legend'>Left to right is readiness. People sit at their own; an objection sits
at the average of everyone who raised it. <b>Right of the dashed line</b> means it is
holding back people who were close, so it is worth rewriting for. <b>Far left</b> means
the people raising it were never buying, which is a targeting problem no copy change
reaches. Square size is how many raised it, and a thick edge is a deal-killer. Hover to
isolate, drag to move, click a person to jump to their conversation.</p>
<script type='application/json' id='graphdata'>{payload}</script>
<script>{GRAPH_JS}</script>"""


GRAPH_JS = r"""
(function () {
  var el = document.getElementById('map');
  var raw = document.getElementById('graphdata');
  if (!el || !raw) return;
  var G = JSON.parse(raw.textContent);
  var N = G.nodes, L = G.links;
  if (!N.length) return;

  var W = 880, PAD_L = 118, PAD_R = 210, PAD_T = 46, PAD_B = 40;
  var NS = 'http://www.w3.org/2000/svg';
  var plotW = W - PAD_L - PAD_R;

  // Measure labels for real: a capital W is not an i, and guessing from character counts
  // is what made every earlier layout overlap. The family comes off the live element so
  // the ruler is the same font the browser will actually draw with.
  var ctx = document.createElement('canvas').getContext('2d');
  var fam = getComputedStyle(el).fontFamily || 'ui-sans-serif, sans-serif';
  N.forEach(function (n) {
    ctx.font = (n.kind === 'person' ? '600 11.5px ' : '600 10.5px ') + fam;
    n.tw = ctx.measureText(n.label).width;
    ctx.font = '10.5px ' + fam;
    n.sw = n.sub ? ctx.measureText(n.sub).width : 0;
    n.lw = n.r + 8 + Math.max(n.tw, n.sw);
    n.bh = n.sub ? 27 : 18;
    // x is DATA and never moves. That is what makes this a chart rather than a blob,
    // and it is also why vertical-only packing always converges.
    n.x = PAD_L + (Math.max(0, Math.min(10, n.x0)) / 10) * plotW;
    n.y = 0;
  });

  var H = Math.max(380, PAD_T + PAD_B + N.length * 36);
  el.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

  // Seed y by readiness rank so the initial state is already close to settled. Warmest
  // first: the eye starts at the top, and the top of the map should be the part you can
  // still do something about, not the people who were never going to buy.
  var sorted = N.slice().sort(function (a, b) { return b.x - a.x; });
  sorted.forEach(function (n, i) {
    n.y = PAD_T + 14 + (i / Math.max(1, sorted.length - 1)) * (H - PAD_T - PAD_B - 28);
  });

  function overlaps(a, b) {
    var ax0 = a.x - a.r - 3, ax1 = a.x + a.lw;
    var bx0 = b.x - b.r - 3, bx1 = b.x + b.lw;
    if (ax1 < bx0 || bx1 < ax0) return 0;
    var oy = (a.bh + b.bh) / 2 + 4 - Math.abs(a.y - b.y);
    return oy > 0 ? oy : 0;
  }

  function separate(rounds) {
    for (var pass = 0; pass < rounds; pass++) {
      var moved = 0;
      for (var i = 0; i < N.length; i++) {
        for (var j = i + 1; j < N.length; j++) {
          var a = N[i], b = N[j], oy = overlaps(a, b);
          if (!oy) continue;
          moved++;
          var s = (a.y <= b.y ? 1 : -1) * (oy / 2 + 0.4);
          if (!a.fixed) a.y -= s;
          if (!b.fixed) b.y += s;
        }
      }
      N.forEach(function (n) {
        n.y = Math.max(PAD_T + n.bh / 2, Math.min(H - PAD_B - n.bh / 2, n.y));
      });
      if (!moved) break;
    }
  }
  separate(700);

  // ---- axis ----
  var gAx = document.createElementNS(NS, 'g');
  el.appendChild(gAx);
  [0, 2, 4, 6, 8, 10].forEach(function (v) {
    var x = PAD_L + (v / 10) * plotW;
    var ln = document.createElementNS(NS, 'line');
    ln.setAttribute('x1', x); ln.setAttribute('x2', x);
    ln.setAttribute('y1', PAD_T - 16); ln.setAttribute('y2', H - PAD_B + 4);
    ln.setAttribute('class', 'grid');
    gAx.appendChild(ln);
    var tx = document.createElementNS(NS, 'text');
    tx.setAttribute('x', x); tx.setAttribute('y', PAD_T - 22);
    tx.setAttribute('text-anchor', 'middle');
    tx.setAttribute('class', 'ax');
    tx.textContent = v;
    gAx.appendChild(tx);
  });
  var wl = PAD_L + 0.3 * plotW;
  var wln = document.createElementNS(NS, 'line');
  wln.setAttribute('x1', wl); wln.setAttribute('x2', wl);
  wln.setAttribute('y1', PAD_T - 16); wln.setAttribute('y2', H - PAD_B + 4);
  wln.setAttribute('class', 'winline');
  gAx.appendChild(wln);
  [[PAD_L, 'start', 'never buying'],
   [W - PAD_R, 'end', 'nearly said yes']].forEach(function (d) {
    var t = document.createElementNS(NS, 'text');
    t.setAttribute('x', d[0]); t.setAttribute('y', H - PAD_B + 22);
    t.setAttribute('text-anchor', d[1]); t.setAttribute('class', 'axlab');
    t.textContent = d[2];
    gAx.appendChild(t);
  });
  var cap = document.createElementNS(NS, 'text');
  cap.setAttribute('x', PAD_L + plotW / 2); cap.setAttribute('y', PAD_T - 34);
  cap.setAttribute('text-anchor', 'middle'); cap.setAttribute('class', 'axlab');
  cap.textContent = 'purchase readiness';
  gAx.appendChild(cap);

  var gL = document.createElementNS(NS, 'g');
  var gN = document.createElementNS(NS, 'g');
  el.appendChild(gL); el.appendChild(gN);

  var lineEls = L.map(function (k) {
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', k.colour);
    p.setAttribute('stroke-opacity', '.26');
    p.setAttribute('stroke-width', '1.3');
    gL.appendChild(p);
    return p;
  });

  // People are circles, objections are squares. Two colour systems share this picture -
  // engagement for people, root cause for objections - and until the shapes differed there
  // was no way to tell a person who got blocked from a PRICE objection at a glance.
  var nodeEls = N.map(function (n) {
    var g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'n ' + n.kind);
    g.setAttribute('tabindex', '0');
    var c;
    if (n.kind === 'person') {
      c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', n.r);
    } else {
      c = document.createElementNS(NS, 'rect');
      c.setAttribute('x', -n.r); c.setAttribute('y', -n.r);
      c.setAttribute('width', 2 * n.r); c.setAttribute('height', 2 * n.r);
      c.setAttribute('rx', 2.5);
    }
    c.setAttribute('fill', n.hollow ? 'none' : n.colour);
    c.setAttribute('fill-opacity', n.kind === 'theme' ? 0.8 : 1);
    c.setAttribute('stroke', n.colour);
    c.setAttribute('stroke-width', n.wide ? 2.6 : (n.hollow ? 1.8 : 1.4));
    g.appendChild(c);
    var t = document.createElementNS(NS, 'text');
    t.setAttribute('class', n.kind === 'person' ? 'pl' : 'tl');
    t.setAttribute('x', n.r + 6);
    t.setAttribute('y', n.sub ? -1 : 4);
    t.textContent = n.label;
    g.appendChild(t);
    if (n.sub) {
      var t2 = document.createElementNS(NS, 'text');
      t2.setAttribute('class', 'pr');
      t2.setAttribute('x', n.r + 6);
      t2.setAttribute('y', 11);
      t2.textContent = n.sub;
      g.appendChild(t2);
    }
    var ttl = document.createElementNS(NS, 'title');
    ttl.textContent = n.title;
    g.appendChild(ttl);
    gN.appendChild(g);
    return g;
  });

  function draw() {
    L.forEach(function (k, i) {
      var a = N[k.s], b = N[k.t];
      var mx = (a.x + b.x) / 2;
      lineEls[i].setAttribute('d', 'M' + a.x.toFixed(1) + ',' + a.y.toFixed(1) +
        ' C' + mx.toFixed(1) + ',' + a.y.toFixed(1) + ' ' + mx.toFixed(1) + ',' +
        b.y.toFixed(1) + ' ' + b.x.toFixed(1) + ',' + b.y.toFixed(1));
    });
    N.forEach(function (n, i) {
      nodeEls[i].setAttribute('transform',
        'translate(' + n.x.toFixed(1) + ',' + n.y.toFixed(1) + ')');
    });
  }
  draw();

  // ---- interaction ----
  var nbr = N.map(function () { return {}; });
  L.forEach(function (k) { nbr[k.s][k.t] = 1; nbr[k.t][k.s] = 1; });

  function focus(i) {
    N.forEach(function (n, j) {
      nodeEls[j].classList.toggle('dim', !(j === i || nbr[i][j]));
    });
    L.forEach(function (k, j) {
      var on = k.s === i || k.t === i;
      lineEls[j].classList.toggle('lit', on);
      lineEls[j].classList.toggle('dim', !on);
    });
  }
  function blur() {
    nodeEls.forEach(function (g) { g.classList.remove('dim'); });
    lineEls.forEach(function (p) { p.classList.remove('dim', 'lit'); });
  }

  nodeEls.forEach(function (g, i) {
    g.addEventListener('mouseenter', function () { focus(i); });
    g.addEventListener('focus', function () { focus(i); });
    g.addEventListener('mouseleave', blur);
    g.addEventListener('blur', blur);
    g.addEventListener('click', function () {
      if (N[i].kind !== 'person' || !N[i].anchor) return;
      var target = document.getElementById(N[i].anchor);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    var dragging = false;
    g.addEventListener('pointerdown', function (e) {
      dragging = true; N[i].fixed = true;
      g.setPointerCapture(e.pointerId); e.preventDefault();
    });
    g.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var pt = el.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      var loc = pt.matrixTransform(el.getScreenCTM().inverse());
      N[i].y = loc.y;                     // x stays on the axis: it is data
      separate(90); draw();
    });
    function stop(e) {
      if (!dragging) return;
      dragging = false; N[i].fixed = false;
      try { g.releasePointerCapture(e.pointerId); } catch (err) {}
      separate(220); draw();
    }
    g.addEventListener('pointerup', stop);
    g.addEventListener('pointercancel', stop);
  });
})();
"""


CSS = """
/* Dark on purpose, and dark only. This is the same room the commercial is shot in - the
   report window in the film is a warm near-black panel with one amber accent, and a page
   that goes white in the middle of that story stops being the same product. */
:root{--bg:#0e0d0c;--fg:#f7f5f1;--dim:#b8b3aa;--faint:#847f76;--line:#2c2926;
--rule:#221f1c;--accent:#f0972f;--glow:rgba(240,151,47,.28);--tint:rgba(224,138,43,.4)}
*{box-sizing:border-box}
html{color-scheme:dark}
body{margin:0;background:var(--bg);color:var(--fg);padding:56px 22px 96px;
font:15.5px/1.6 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,
Helvetica,ui-sans-serif,sans-serif;-webkit-font-smoothing:antialiased;
background-image:radial-gradient(880px 420px at 50% -8%,rgba(240,151,47,.07),transparent 70%);
background-repeat:no-repeat;background-attachment:fixed}
.wrap{max-width:720px;margin:0 auto}
.head{display:flex;align-items:baseline;gap:16px;flex-wrap:wrap}
h1{font-size:19px;font-weight:600;margin:0;letter-spacing:-.01em}
.meta{color:var(--faint);font-size:13px;margin:0}
/* the numbers strip, straight off the report window in the film */
.stats{display:flex;flex-wrap:wrap;gap:38px;margin:24px 0 0;padding:20px 0;
border-top:1px solid var(--rule);border-bottom:1px solid var(--rule)}
.stat b{display:block;font-size:30px;font-weight:600;letter-spacing:-.02em;line-height:1.1;
font-variant-numeric:tabular-nums}
.stat span{display:block;margin-top:6px;font-size:10.5px;letter-spacing:.22em;
text-transform:uppercase;color:var(--faint);font-weight:600}
.stat i{font-style:normal;color:var(--faint);font-size:17px;font-weight:400}
h2{font-size:11px;text-transform:uppercase;letter-spacing:.24em;color:var(--faint);
font-weight:600;margin:56px 0 18px;padding-bottom:9px;border-bottom:1px solid var(--rule);
position:relative}
h2::after{content:'';position:absolute;left:0;bottom:-1px;width:32px;height:1px;
background:var(--accent)}
/* THE CALL. One card, one word, one sentence - the beat the film ends the report on. */
.call{margin:30px 0 0;padding:24px 28px;border:1px solid var(--tint);border-radius:10px;
background:linear-gradient(180deg,rgba(224,138,43,.09),rgba(224,138,43,.02));
box-shadow:0 0 44px rgba(240,151,47,.06),inset 0 0 40px rgba(240,151,47,.03)}
.call .lab{font-size:10.5px;letter-spacing:.28em;text-transform:uppercase;
color:var(--faint);font-weight:600;margin-bottom:11px;line-height:1.6}
.call .word{font-size:44px;font-weight:600;letter-spacing:.02em;color:var(--accent);
line-height:1;text-shadow:0 0 26px var(--glow)}
.call p{margin:13px 0 0;font-size:16px;line-height:1.5;color:#e6e2da}
.call p b{color:var(--accent);font-weight:600}
.do{margin:18px 0 0;padding-left:15px;border-left:2px solid var(--accent)}
.do span{font-size:10.5px;text-transform:uppercase;letter-spacing:.24em;color:var(--accent);
font-weight:600;display:block;margin-bottom:4px}
details{margin:22px 0 0;font-size:14px}
summary{cursor:pointer;color:var(--dim);font-size:13px}
summary:hover{color:var(--accent)}
details pre{white-space:pre-wrap;font:13.5px/1.55 inherit;color:var(--dim);margin:10px 0 0;
padding-left:15px;border-left:1px solid var(--line)}
.row{display:flex;align-items:baseline;gap:11px;padding:8px 0;border-bottom:1px solid var(--rule)}
.row:last-child{border-bottom:none}
.dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;transform:translateY(-1px)}
.dot.hollow{background:transparent!important;box-shadow:inset 0 0 0 1.5px var(--faint)}
.nm{flex:1 1 auto;min-width:0}
.nm i{font-style:normal;color:var(--faint);font-size:12.5px;display:block}
.did{color:var(--dim);font-size:12.5px;white-space:nowrap}
.did em{font-style:normal;color:var(--fg)}
.thread{margin:0 0 34px;padding:0 0 30px;border-bottom:1px solid var(--rule)}
.thread:last-child{border-bottom:none}
.who{font-weight:600;font-size:16px;letter-spacing:-.01em}
.sub{color:var(--faint);font-size:12.5px;margin:1px 0 12px}
.state{font-size:12.5px;color:var(--dim);margin:0 0 12px;display:flex;align-items:center;gap:7px}
.said{margin:0 0 12px;padding-left:15px;border-left:2px solid var(--line);white-space:pre-wrap;
color:var(--fg)}
.quiet{color:var(--faint);font-size:13.5px;margin:0 0 12px;font-style:italic}
.think{color:var(--dim);font-size:13.5px;margin:0 0 12px}
.think b{font-weight:600;color:var(--faint);font-size:10.5px;text-transform:uppercase;
letter-spacing:.16em;margin-right:7px}
.adapt{color:var(--faint);font-size:13px;margin:14px 0 10px;padding-left:15px;
border-left:1px dashed var(--line);white-space:pre-wrap}
/* objections read like the list in the film: a bar in the cause's colour, the cause
   itself set small and wide on the right */
.obj{margin:7px 0;font-size:14.5px;padding:7px 0 7px 15px;
border-left:3px solid var(--c,var(--faint));display:flex;gap:16px;align-items:baseline}
.obj span{flex:1 1 auto;min-width:0}
.obj s{text-decoration:none;margin-left:auto;flex:0 0 auto;font-size:10px;font-weight:600;
letter-spacing:.2em;text-transform:uppercase;color:var(--c,var(--faint));white-space:nowrap}
.stepmark{font-size:10.5px;text-transform:uppercase;letter-spacing:.2em;color:var(--faint);
font-weight:600;margin:18px 0 9px}
.foot{color:var(--faint);font-size:12.5px;margin:56px 0 0;padding-top:14px;
border-top:1px solid var(--rule)}
.mapwrap{overflow-x:auto;margin:0 -22px}
svg.map{display:block;width:100%;min-width:700px;height:auto;touch-action:none}
svg.map .n{cursor:pointer}
svg.map .n circle,svg.map .n rect,svg.map .n text,svg.map line{transition:opacity .13s}
svg.map .n.dim{opacity:.13}
svg.map line.dim{opacity:.05}
svg.map line.lit{stroke-opacity:.85;stroke-width:2}
svg.map .n:focus{outline:none}
svg.map .n:focus circle,svg.map .n:focus rect{stroke-width:3}
svg.map .grid{stroke:var(--rule);stroke-width:1}
svg.map .winline{stroke:var(--line);stroke-width:1;stroke-dasharray:4 4}
svg.map text{font-family:inherit}
svg.map .ax{font-size:10px;fill:var(--faint)}
svg.map .axlab{font-size:10px;fill:var(--faint);letter-spacing:.14em;
text-transform:uppercase}
.mapnote{font-size:14.5px;margin:0 0 16px;padding-left:15px;
border-left:2px solid var(--accent)}
.mapnote b{color:var(--accent);font-weight:600}
svg.map .tl{font-size:10.5px;font-weight:600;fill:var(--dim)}
svg.map .pl{font-size:11.5px;font-weight:600;fill:var(--fg)}
svg.map .pr{font-size:10.5px;fill:var(--faint)}
.legend{color:var(--faint);font-size:12px;margin:10px 0 0}
.legend span{display:inline-block;margin-right:13px;white-space:nowrap}
.legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;
vertical-align:-1px}
/* the shape key, drawn the way the map draws them */
.legend.key{color:var(--dim)}
.legend .k-person{border-radius:50%;background:var(--dim)}
.legend .k-live{background:var(--faint)}
.legend .k-dead{background:transparent;box-shadow:inset 0 0 0 1.5px var(--faint)}
"""


def build(report: dict, reactions: list[dict], personas: list[dict], brief: dict) -> str:
    mode = report.get("mode", "dm")
    ch = report.get("channel") or {}
    st = ch.get("states") or {}

    def word(engagement: str) -> str:
        return st.get(engagement, engagement or "?")

    n = report["n"]
    by_name = {str(p.get("name", "")).strip(): p for p in personas}
    outcome = {p["persona"]: p for p in report["personas"]}
    steps_in = brief.get("pitch_steps") or []

    o: list[str] = []
    add = o.append

    add("<div class='head'>")
    add(f"<h1>{esc(report.get('run') or 'Crowdflow run')}</h1>")
    add(f"<p class='meta'>{n} people &middot; {esc(ch.get('name', mode))} &middot; "
        f"{len(steps_in)} step{'' if len(steps_in) == 1 else 's'}"
        + (f" &middot; goal: {esc(report['goal'])}" if report.get("goal") else "") + "</p>")
    add("</div>")

    # ---- the numbers, four of them ----
    # All three of the /n figures are "how many of the n people ever did this", counted the
    # same way, because a strip where one number means "at step 1" and the next means "at
    # any point" is a strip nobody can add up. Objections are the clustered themes, the same
    # count aggregate.py calls "separate objections" and the same nodes the map draws - the
    # raw total counts one person saying "never heard of you" three times as three.
    opened = sum(1 for r in reactions
                 if any(str(s.get("engagement", "")).lower() in LISTENING
                        for s in r.get("steps", [])))
    replied = sum(1 for r in reactions
                  if any(str(s.get("verbal_response") or "").strip()
                         for s in r.get("steps", [])))
    add("<div class='stats'>"
        + "".join(f"<div class='stat'><b>{v}<i>/{n}</i></b><span>{lab}</span></div>"
                  if slash else f"<div class='stat'><b>{v}</b><span>{lab}</span></div>"
                  for v, lab, slash in [
                      (opened, "opened" if mode == "email" else "listened", True),
                      (replied, "replied", True),
                      (report.get("conversions", 0), "converted", True),
                      (len(report.get("objections") or []), "objections", False)])
        + "</div>")

    # ---- the call ----
    h = report.get("headline") or {}
    diag = (report.get("diagnosis") or [{}])[0]
    if diag.get("kind"):
        add("<div class='call'>")
        if diag.get("evidence"):
            add(f"<div class='lab'>{esc(strongest(diag['evidence']))}. Fix this first.</div>")
        add(f"<div class='word'>{esc(diag['kind'])}</div>")
        add(f"<p><b>{esc(sentence(diag['headline']))}.</b> "
            f"{esc(sentence(diag['means']))}.</p>")
        add("</div>")
    todo = undouble(h.get("do_this_first", ""), diag)
    if todo:
        add(f"<div class='do'><span>Do this first</span>{esc(todo)}</div>")

    # The pitch, once. Step 1 is verbatim to everyone, so repeating it per person is noise.
    if steps_in:
        add("<details><summary>What was sent</summary>")
        for i, s in enumerate(steps_in, 1):
            label = f"Step {i}" if len(steps_in) > 1 else ""
            add(f"<pre>{esc(label + (chr(10) if label else ''))}{esc(s)}</pre>")
        add("</details>")

    order = sorted(reactions,
                   key=lambda r: -outcome.get(persona_name(r), {}).get("cumulative_score", 0))

    # ---- the map ----
    add(mindmap(report, personas))

    # ---- who did what ----
    add("<h2>Who did what</h2>")
    for row in order:
        name = persona_name(row)
        res = outcome.get(name, {})
        p = by_name.get(name, {})
        eng = str(res.get("engagement", "")).lower()
        hollow = " hollow" if eng == "tuned_out" else ""
        replied = any(str(s.get("verbal_response") or "").strip()
                      for s in row.get("steps", []))
        did = word(eng) + (" &middot; <em>replied</em>" if replied else "")
        add(f"<div class='row'><span class='dot{hollow}' style='background:{colour(eng)}'>"
            f"</span><span class='nm'>{esc(name)}"
            + (f"<i>{esc(p.get('occupation', ''))}</i>" if p.get("occupation") else "")
            + f"</span><span class='did'>{did}</span></div>")

    # ---- conversations ----
    add("<h2>Conversations</h2>")
    for row in order:
        name = persona_name(row)
        res = outcome.get(name, {})
        p = by_name.get(name, {})
        eng = str(res.get("engagement", "")).lower()
        bits = [p.get("occupation"), p.get("location")]
        meta = ", ".join(str(b) for b in bits if b)

        add(f"<div class='thread' id='{slugify(name)}'>")
        add(f"<div class='who'>{esc(name)}</div>")
        if meta:
            add(f"<div class='sub'>{esc(meta)}</div>")
        hollow = " hollow" if eng == "tuned_out" else ""
        mood = row.get("mood", "")
        add(f"<div class='state'><span class='dot{hollow}' "
            f"style='background:{colour(eng)}'></span>{esc(word(eng))}"
            + (f" &middot; {esc(mood)}" if mood else "") + "</div>")

        multi = len([s for s in row.get("steps", []) if not s.get("no_response")]) > 1
        for i, s in enumerate(row.get("steps", []), 1):
            if s.get("no_response"):
                continue
            step_no = s.get("step", i)
            if multi:
                head = "Closing ask" if s.get("is_close") else f"Step {step_no}"
                add(f"<div class='stepmark'>{esc(head)}</div>")

            # Only show what was sent when the rep adapted it. Step 1 is always verbatim.
            if s.get("sent") and (step_no > 1 or s.get("is_close")):
                add(f"<div class='adapt'>{esc(s['sent'])}</div>")

            reply = str(s.get("verbal_response") or "").strip()
            if reply:
                add(f"<div class='said'>{esc(reply)}</div>")
            elif eng in GONE and not multi:
                add(f"<p class='quiet'>No reply. {esc(word(eng))}.</p>")
            elif str(s.get("engagement", "")).lower() not in LISTENING:
                add("<p class='quiet'>Never opened it.</p>")
            else:
                add("<p class='quiet'>Read it. Did not reply.</p>")

            if s.get("internal_thoughts"):
                add(f"<div class='think'><b>Thinking</b> {esc(s['internal_thoughts'])}</div>")

            for raw in (s.get("objections") or []):
                text, cause, _theme = unpack_objection(raw)
                if text:
                    add(f"<div class='obj' style='--c:{CAUSE_COLOUR.get(cause, '#8a857b')}'>"
                        f"<span>{esc(text)}</span><s>{esc(cause or '')}</s></div>")
        add("</div>")

    add("<p class='foot'>These are simulated people. The reasons are checkable against what "
        "you know about your market. The numbers compare one run against another and are not "
        "a forecast.</p>")
    return "\n".join(o)


def main() -> None:
    ap = argparse.ArgumentParser(description="Render a Crowdflow run as a readable page.")
    ap.add_argument("run_dir", type=Path)
    ap.add_argument("-o", "--out", type=Path, help="defaults to <run_dir>/threads.html")
    args = ap.parse_args()

    report_path = args.run_dir / "report.json"
    if not report_path.exists():
        sys.exit(f"error: {report_path} not found - run aggregate.py first")
    report = json.loads(report_path.read_text())
    brief, personas, reactions = load_run(args.run_dir)

    body = build(report, reactions, personas, brief)
    title = esc(report.get("run") or args.run_dir.name)
    page = ("<!doctype html><html><head><meta charset='utf-8'>"
            "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>{title}</title><style>{CSS}</style></head>"
            f"<body><div class='wrap'>{body}</div></body></html>")

    out = args.out or (args.run_dir / "threads.html")
    out.write_text(page, encoding="utf-8")
    print(f"wrote {out}  ({report['n']} conversations)")


if __name__ == "__main__":
    main()
