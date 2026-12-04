#!/usr/bin/env python3
"""Build design/mockups/mockups.html from real archive data (run from repo root).

Ideas 1 (the score field) and 3 (arcs as the hero). Data is real except the
arc's "Still unknown" and "What would resolve it", which the live pipeline does
not produce yet (see arcs-feasibility-2026-12-04.md); they are marked on the page.
"""
import glob, html, json, sys
from pathlib import Path
sys.path.insert(0, "app/src"); sys.path.insert(0, "web/tools")
from pipeline.dedupe import merge_same_story

ev = {}
for p in sorted(glob.glob("web/data/archive/2*.json")):
    for e in json.load(open(p))["events"]:
        ev[e["id"]] = e
merged = merge_same_story(list(ev.values()))
recent = [e for e in merged if e["event_date"][:10] >= "2026-12-01"]
above = sorted([e for e in recent if e["composite"] >= 5.5 and e.get("summary_kind") == "llm"],
               key=lambda e: -e["composite"])[:15]
below = [e for e in recent if 4.0 <= e["composite"] < 5.5][:22]

DOM = {"Geopolitics": "#b3a5f5", "Science & Medicine": "#6fd3a2", "AI & Technology": "#8ab4ff",
       "Macroeconomics": "#e8c56a", "Climate & Energy": "#4fd2e8", "Policy & Law": "#eda0c8"}

def pt(e, i):
    # jitter by id so half-step scores that coincide stay readable
    h = int(e["id"][:4], 16)
    jx, jy = ((h % 7) - 3) * 0.09, (((h // 7) % 7) - 3) * 0.09
    return e["permanence"] + jx, e["scale"] + jy

def field(events, faint, sel=None, size=330):
    pad, lo, hi = 14, 3.0, 9.5
    def X(v): return pad + (v - lo) / (hi - lo) * (size - 2 * pad)
    def Y(v): return size - pad - (v - lo) / (hi - lo) * (size - 2 * pad)
    s = [f'<svg viewBox="0 0 {size} {size}" width="{size}" height="{size}" class="field">']
    # cleared region: scale + permanence >= 11 (composite >= 5.5)
    ax, ay = X(11 - hi), Y(hi)       # where line meets top edge (scale=hi)
    bx, by = X(hi), Y(11 - hi)       # where line meets right edge (perm=hi)
    s.append(f'<polygon points="{ax:.1f},{ay:.1f} {X(hi):.1f},{Y(hi):.1f} {bx:.1f},{by:.1f}" fill="url(#clear)"/>')
    s.append(f'<line x1="{ax:.1f}" y1="{ay:.1f}" x2="{bx:.1f}" y2="{by:.1f}" stroke="#8ab4ff" stroke-width="1.4" stroke-dasharray="4 5" opacity=".85"/>')
    for g in (4, 5, 6, 7, 8, 9):
        s.append(f'<line x1="{X(g):.1f}" y1="{pad}" x2="{X(g):.1f}" y2="{size-pad}" stroke="#27436e" stroke-width=".6" opacity=".6"/>')
        s.append(f'<line x1="{pad}" y1="{Y(g):.1f}" x2="{size-pad}" y2="{Y(g):.1f}" stroke="#27436e" stroke-width=".6" opacity=".6"/>')
    for e in faint:
        x, y = pt(e, 0); s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="3.2" fill="#a9bcd6" opacity=".28"/>')
    for i, e in enumerate(events):
        x, y = pt(e, i); c = DOM.get(e["domains"][0], "#8ab4ff") if e["domains"] else "#8ab4ff"
        r = 7.5 if e is sel else 6
        if e is sel: s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="15" fill="{c}" opacity=".22"/>')
        s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="{r}" fill="{c}" stroke="#0b1e3f" stroke-width="2"/>')
    s.append(f'<text x="{size-pad}" y="{size-2}" text-anchor="end" class="ax">lasts longer →</text>')
    s.append(f'<text x="2" y="{pad+4}" class="ax">↑ touches more people</text>')
    s.append(f'<text x="{bx-6:.1f}" y="{by+16:.1f}" text-anchor="end" class="bar">your bar 5.5</text>')
    s.append('<defs><linearGradient id="clear" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8ab4ff" stop-opacity=".02"/><stop offset="1" stop-color="#8ab4ff" stop-opacity=".16"/></linearGradient></defs></svg>')
    return "".join(s), X, Y

sel = above[0]
fld, X, Y = field(above, below, sel)
sel_x, sel_y = pt(sel, 0)
quiet_fld, *_ = field([], below[:10])
quiet_fld = quiet_fld.replace('class="field"', 'class="field"')

def pill(e):
    c = DOM.get(e["domains"][0], "#8ab4ff") if e["domains"] else "#8ab4ff"
    return f'<span class="pill" style="color:{c}">{html.escape(e["domains"][0] if e["domains"] else "")}</span>'

# arc: Nvidia CEO testimony, three days (real merged events)
arc_events = sorted([e for e in merged if "Myanmar" in e["headline"] and "International Court" in e["headline"]], key=lambda e: e["event_date"])
byday = {}
for e in arc_events:
    byday.setdefault(e["event_date"][:10], e)
nv = list(byday.values())[:3]
print([(e["event_date"][:10], e["composite"]) for e in nv])

CSS = """
*{box-sizing:border-box}body{margin:0;background:#050d1f;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#edf3fc}
.stage{display:flex;gap:28px;padding:28px;flex-wrap:wrap;justify-content:center}
figure{margin:0;width:390px}figcaption{font-size:13px;color:#a9bcd6;margin:10px 4px 0;line-height:1.45}
.phone{width:390px;height:844px;border-radius:44px;overflow:hidden;position:relative;border:1px solid #27436e;
 background:radial-gradient(120% 55% at 50% -8%,rgba(37,101,199,.24),transparent 62%),radial-gradient(90% 45% at 100% 105%,rgba(138,180,255,.13),transparent 60%),#0b1e3f}
.top{padding:56px 22px 0}.kick{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#a9bcd6;font-weight:700}
h1{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-weight:600;font-size:30px;margin:6px 0 4px;letter-spacing:-.015em;line-height:1.15}
.sub{color:#a9bcd6;font-size:14px;line-height:1.45;margin:0}
.fieldwrap{margin:16px 20px 0;padding:10px;border-radius:26px;background:rgba(21,44,82,.72);border:1px solid rgba(39,67,110,.7);position:relative}
.field{display:block;width:100%;height:auto}.ax{fill:#a9bcd6;font-size:10px;letter-spacing:.04em}.bar{fill:#b9d2ff;font-size:10.5px;font-weight:600}
.lab{position:absolute;font-size:11px;font-weight:600;color:#edf3fc;background:rgba(11,30,63,.82);padding:3px 8px;border-radius:999px;border:1px solid #27436e;white-space:nowrap;max-width:190px;overflow:hidden;text-overflow:ellipsis}
.sheet{position:absolute;left:12px;right:12px;bottom:104px;background:#152c52;border:1px solid #27436e;border-radius:28px;padding:16px 18px 16px;box-shadow:0 20px 50px -10px rgba(0,0,0,.6)}
.sheet h2{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:19px;margin:8px 0 8px;line-height:1.22;font-weight:600}
.pill{font-size:11px;font-weight:700;letter-spacing:.04em;padding:3px 10px;border-radius:999px;background:rgba(138,180,255,.12)}
.meter{display:grid;grid-template-columns:86px 1fr 28px;gap:8px;align-items:center;font-size:12px;color:#a9bcd6;margin:4px 0}
.track{height:7px;border-radius:99px;background:#1c3560;overflow:hidden}.track i{display:block;height:100%;background:#8ab4ff;border-radius:99px}
.dock{position:absolute;left:10px;right:10px;bottom:12px;border-radius:34px;padding:8px 14px 6px;background:rgba(21,44,82,.82);border:1px solid rgba(39,67,110,.8);backdrop-filter:blur(14px);display:flex;justify-content:space-between;color:#a9bcd6}
.dock span{width:44px;height:44px;display:grid;place-items:center;font-size:19px}.dock small{position:absolute;left:0;right:0;bottom:3px;text-align:center;font-size:10px;opacity:.8}.dock{height:78px;align-items:flex-start}
.quiet{margin:26px 28px 0;text-align:center}.quiet p{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:24px;margin:10px 0 6px}.quiet small{color:#a9bcd6;font-size:14px;line-height:1.5;display:block}
.btn{display:inline-block;margin-top:14px;border:1px solid #8ab4ff;color:#b9d2ff;padding:11px 20px;border-radius:999px;font-size:14px}
.spark{margin:14px 0 0}
.tl{position:relative;margin:10px 22px 0 30px;padding-left:22px;border-left:2px solid #27436e}
.node{position:relative;margin:0 0 15px}.node:before{content:"";position:absolute;left:-30px;top:5px;width:14px;height:14px;border-radius:50%;background:#0b1e3f;border:3px solid #8ab4ff}
.node.now:before{background:#8ab4ff;box-shadow:0 0 0 6px rgba(138,180,255,.18)}.node.quiet2:before{border-style:dashed;border-color:#5a6f92}
.when{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#a9bcd6;font-weight:700}
.node h3{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:17px;line-height:1.25;margin:3px 0 4px;font-weight:600}
.node p{margin:0;font-size:13px;color:#a9bcd6;line-height:1.45}.sc{display:inline-block;font-size:12px;font-weight:700;color:#e8c56a;background:#3d2f0c;border-radius:99px;padding:2px 9px;margin-left:6px}
.box{margin:6px 22px 0;padding:14px 16px;border-radius:22px;background:rgba(28,53,96,.6);border:1px solid rgba(39,67,110,.7)}
.box h4{margin:0 0 6px;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#a9bcd6}.box li,.box p{font-size:14px;line-height:1.45;margin:3px 0}.box ul{margin:0;padding-left:18px}
.draft{display:inline-block;font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:#e8c56a;border:1px dashed #e8c56a;border-radius:99px;padding:1px 8px;margin-left:8px;vertical-align:middle}
"""

def dock(txt):
    return f'<div class="dock"><span>≡</span><span>↻</span><span>☰</span><span>◉</span><span>⛶</span><span>i</span><span>▽</span><small>{txt}</small></div>'

labels = ""
placed = []
for e in above[:3]:
    x, y = pt(e, 0)
    px = 10 + X(x) / 330 * (390 - 40 - 20)
    py = 10 + Y(y) / 330 * (390 - 40 - 20)
    short = e["headline"].split(":")[0][:34]
    while any(abs(py - q) < 24 for q in placed):
        py += 24
    placed.append(py)
    labels += (f'<div class="lab" style="left:{px-12:.0f}px;top:{py-30:.0f}px;transform:translateX(-100%)">'
               f'{html.escape(short)}</div>')

def meter(label, v): return f'<div class="meter"><span>{label}</span><div class="track"><i style="width:{v*10}%"></i></div><b style="color:#edf3fc">{v:.1f}</b></div>'

s1 = f'''<figure><div class="phone"><div class="top"><div class="kick">Thursday · Dec 4</div><h1>{len(above)} things mattered</h1>
<p class="sub">Each dot is a story. Further up and right means more people, for longer. Dots past the dashed line cleared your bar.</p></div>
<div class="fieldwrap">{fld}{labels}</div>
<div class="sheet">{pill(sel)}<h2>{html.escape(sel["headline"])}</h2>{meter("Scale", sel["scale"])}{meter("Permanence", sel["permanence"])}
<div style="font-size:12px;color:#a9bcd6;margin-top:6px">{sel["outlet_count"]} outlets · tap to read the card</div></div>{dock("Updated 6:52 AM · Next about 12:17 PM")}</div>
<figcaption><b>Idea 1: the score as the interface.</b> A busy day, from this week's real data (duplicates merged). The dashed line is the reader's bar (composite 5.5); dragging it would be the "dial". Tap a dot for its card.</figcaption></figure>'''

s2 = f'''<figure><div class="phone"><div class="top"><div class="kick">Saturday · quiet</div><h1>Nothing today</h1>
<p class="sub">Faint dots are stories that did not clear your bar. The field is empty where it matters.</p></div>
<div class="fieldwrap">{quiet_fld}</div>
<div class="quiet"><p>That is everything.</p><small>Nothing cleared your bar of 5.5. There is nothing to catch up on.</small><span class="btn">Lower my bar</span></div>{dock("Updated 6:52 AM · Next about 12:17 PM")}</div>
<figcaption><b>Silence as a designed state.</b> A quiet day is a calm, empty field with one honest sentence, never filler.</figcaption></figure>'''

def node(e, cls="", note=""):
    d = e["event_date"][5:10].replace("-", "/")
    return f'<div class="node {cls}"><div class="when">{d}</div><h3>{html.escape(e["headline"])}<span class="sc">{e["composite"]:.1f}</span></h3><p>{note}</p></div>'

nodes = "".join(node(e, "now" if i == len(nv) - 1 else "", n) for i, (e, n) in enumerate(zip(nv, [
    "The court finds Myanmar responsible for genocide against the Rohingya.",
    "The ruling is followed by an order for reparations; the story settles."])))
quiet_node = '<div class="node quiet2"><div class="when">Dec 4 · nothing new</div><p>No development in 10 days. This card stays quiet until there is one, and closes itself if nothing comes.</p></div>'

def sy(v): return 50 - (v - 5.0) / 3.0 * 34
_xs = [8 + i * (330 / max(1, len(nv) - 1)) for i in range(len(nv))]
sparkline = ('<polyline fill="none" stroke="#8ab4ff" stroke-width="2.2" points="' +
             " ".join(f"{x:.0f},{sy(e['composite']):.0f}" for x, e in zip(_xs, nv)) + '"/>' +
             "".join(f'<circle cx="{x:.0f}" cy="{sy(e["composite"]):.0f}" r="{4.5 if i == len(nv)-1 else 3.5}" fill="#8ab4ff"/>' for i, (x, e) in enumerate(zip(_xs, nv))))
s3 = f'''<figure><div class="phone"><div class="top"><div class="kick">Following · since Nov 19 · {len(nv)} updates</div><h1>Myanmar and the genocide ruling</h1>
<p class="sub"><span class="pill" style="color:#b3a5f5">Geopolitics</span>&nbsp; <span class="pill" style="color:#eda0c8">Policy &amp; Law</span>&nbsp; Stalled</p></div>
<svg class="spark" viewBox="0 0 346 60" width="346" height="60" style="margin-left:22px">{sparkline}<text x="8" y="10" fill="#a9bcd6" font-size="10">how much it matters, over time</text></svg>
<div class="tl">{nodes}{quiet_node}</div>
<div class="box"><h4>Still unknown <span class="draft">design draft</span></h4><ul><li>Whether Myanmar complies with the reparations order.</li><li>How the order will be enforced.</li></ul></div>
<div class="box" style="margin-top:10px"><h4>This resolves when <span class="draft">design draft</span></h4><p>Reparations are paid or enforcement is formally refused.</p></div>{dock("Updated 6:52 AM")}</div>
<figcaption><b>Idea 3: arcs as the hero.</b> Real events (duplicates merged) and real scores. The two boxes are a draft of what the pipeline would write; it does not produce them yet. The quiet node is the point: no change is information.</figcaption></figure>'''

page = f'<!doctype html><meta charset="utf-8"><title>Mockups: score field and arcs</title><style>{CSS}</style><div class="stage">{s1}{s2}{s3}</div>'
Path("design/mockups/mockups.html").write_text(page, encoding="utf-8")
print("events in field", len(above), "faint", len(below), "arc events", len(nv))
