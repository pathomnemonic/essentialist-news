#!/usr/bin/env python3
"""Round 2 mockups (run from repo root): two bars, a headline reel instead of
clipped labels, the first-use coach, and the Settings 'Your bars' group.
Real archive data; additive, does not touch build.py or its outputs."""
import glob, html, json, sys
from pathlib import Path
sys.path.insert(0, "app/src")
from pipeline.dedupe import merge_same_story


ev = {}
for p in sorted(glob.glob("web/data/archive/2*.json")):
    for e in json.load(open(p))["events"]:
        ev[e["id"]] = e
merged = merge_same_story(list(ev.values()))
recent = [e for e in merged if e["event_date"][:10] >= "2026-12-01" and e.get("summary_kind") == "llm"]
P = S = 5.5
above = sorted([e for e in recent if e["scale"] >= S and e["permanence"] >= P], key=lambda e: -e["composite"])
below = [e for e in recent if e not in above and e["composite"] >= 4.0]
days = len({e["event_date"][:10] for e in recent})
perday = len(above) / max(1, days)
print("both-bars events", len(above), "over", days, "days =", round(perday, 1), "/day; composite-only", len([e for e in recent if e["composite"] >= 5.5]))
reel = above[:8]
sel = reel[2]

DOM = {"Geopolitics": "#b3a5f5", "Science & Medicine": "#6fd3a2", "AI & Technology": "#8ab4ff",
       "Macroeconomics": "#e8c56a", "Climate & Energy": "#4fd2e8", "Policy & Law": "#eda0c8"}
col = lambda e: DOM.get(e["domains"][0], "#8ab4ff") if e["domains"] else "#8ab4ff"

def pt(e):
    h = int(e["id"][:4], 16)
    return e["permanence"] + ((h % 7) - 3) * 0.08, e["scale"] + (((h // 7) % 7) - 3) * 0.08

def field(size=318, selected=None, grips=True, dim=False):
    pad, lo, hi = 18, 3.0, 9.5
    X = lambda v: pad + (v - lo) / (hi - lo) * (size - 2 * pad)
    Y = lambda v: size - pad - (v - lo) / (hi - lo) * (size - 2 * pad)
    s = [f'<svg viewBox="0 0 {size} {size}" width="{size}" height="{size}" class="field">']
    s.append('<defs><linearGradient id="q" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8ab4ff" stop-opacity=".05"/><stop offset="1" stop-color="#8ab4ff" stop-opacity=".2"/></linearGradient></defs>')
    s.append(f'<rect x="{X(P):.1f}" y="{pad}" width="{X(hi)-X(P):.1f}" height="{Y(S)-pad:.1f}" rx="10" fill="url(#q)"/>')
    for g in (4, 5, 6, 7, 8, 9):
        s.append(f'<line x1="{X(g):.1f}" y1="{pad}" x2="{X(g):.1f}" y2="{size-pad}" stroke="#27436e" stroke-width=".6" opacity=".5"/>')
        s.append(f'<line x1="{pad}" y1="{Y(g):.1f}" x2="{size-pad}" y2="{Y(g):.1f}" stroke="#27436e" stroke-width=".6" opacity=".5"/>')
    s.append(f'<line x1="{X(P):.1f}" y1="{pad}" x2="{X(P):.1f}" y2="{size-pad}" stroke="#8ab4ff" stroke-width="1.5" stroke-dasharray="4 5" opacity=".9"/>')
    s.append(f'<line x1="{pad}" y1="{Y(S):.1f}" x2="{size-pad}" y2="{Y(S):.1f}" stroke="#8ab4ff" stroke-width="1.5" stroke-dasharray="4 5" opacity=".9"/>')
    for e in below:
        x, y = pt(e); s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="3" fill="#a9bcd6" opacity=".25"/>')
    for e in above:
        x, y = pt(e); c = col(e); on = selected is e
        if on:
            s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="22" fill="{c}" opacity=".16"/><circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="13" fill="none" stroke="{c}" stroke-width="1.5" opacity=".8"/>')
        s.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="{7.5 if on else 5.5}" fill="{c}" stroke="#0b1e3f" stroke-width="2"/>')
    s.append(f'<text x="{size-pad}" y="{size-3}" text-anchor="end" class="ax">Permanence: lasts longer →</text>')
    s.append(f'<text x="{pad}" y="12" class="ax">↑ Scale: touches more people</text>')
    s.append('</svg>')
    g = ""
    if grips:
        g = (f'<div class="grip gy" style="top:{10+Y(S)-20:.0f}px">⇅ {S}</div>'
             f'<div class="grip gx" style="left:{10+X(P)-24:.0f}px">⇄ {P}</div>')
    return "".join(s) + g

CSS = open("design/mockups/mockups.html").read().split("<style>")[1].split("</style>")[0] + """
.fieldwrap{margin:12px 14px 0 20px;padding:10px 10px 30px 10px}
.grip{position:absolute;background:#8ab4ff;color:#06142e;font-weight:800;font-size:13px;border-radius:999px;height:34px;min-width:58px;display:grid;place-items:center;box-shadow:0 0 0 5px rgba(138,180,255,.2),0 4px 12px rgba(0,0,0,.4);z-index:2}
.gy{left:-14px}.gx{bottom:-6px}
.reel{position:absolute;left:12px;right:12px;bottom:100px;border-radius:28px;padding:15px 18px 12px;background:#152c52;border:1px solid #27436e;box-shadow:0 20px 50px -10px rgba(0,0,0,.6)}
.reel h2{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:19px;margin:8px 0 6px;line-height:1.24;font-weight:600}
.reel .row{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#a9bcd6;margin-top:6px}
.pager{display:flex;gap:5px}.pager i{width:6px;height:6px;border-radius:50%;background:#35507e}.pager i.on{width:18px;border-radius:99px;background:#8ab4ff}
.scr{font-size:12px;font-weight:700;color:#e8c56a;background:#3d2f0c;border-radius:99px;padding:2px 9px}
.dim{position:absolute;inset:0;background:rgba(5,13,31,.68);z-index:3}
.coach{position:absolute;left:16px;right:16px;bottom:112px;z-index:5;background:#1c3560;border:1px solid #3a5a90;border-radius:28px;padding:20px 20px 16px;box-shadow:0 24px 60px rgba(0,0,0,.6)}
.coach h3{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:22px;margin:0 0 6px;font-weight:600}.coach p{margin:0 0 12px;color:#c9d8ee;font-size:14.5px;line-height:1.5}
.coach .nav{display:flex;justify-content:space-between;align-items:center}.skip{color:#a9bcd6;font-size:14px}.next{background:#8ab4ff;color:#06142e;font-weight:700;padding:11px 22px;border-radius:999px;font-size:14px}
.pointer{position:absolute;z-index:4;color:#8ab4ff;font-size:12px;font-weight:700;background:#0b1e3f;border:1px solid #8ab4ff;border-radius:999px;padding:4px 10px}
.set{margin:14px 16px 0;background:rgba(21,44,82,.88);border:1px solid rgba(39,67,110,.7);border-radius:26px;padding:18px 18px 16px}
.set h4{margin:0 0 2px;font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:20px;font-weight:600}.set .hint{color:#a9bcd6;font-size:13px;line-height:1.45;margin:0 0 12px}
.sl{margin:14px 0 4px;font-size:14px;display:flex;justify-content:space-between}.sl b{color:#8ab4ff}
.rail{position:relative;height:6px;border-radius:99px;background:#1c3560;margin:12px 4px 18px}.rail i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:#8ab4ff}.rail u{position:absolute;top:-9px;width:24px;height:24px;border-radius:50%;background:#edf3fc;box-shadow:0 2px 8px rgba(0,0,0,.5);margin-left:-12px}
.count{margin-top:6px;padding:12px 14px;border-radius:18px;background:rgba(138,180,255,.1);font-size:14px;line-height:1.45}.count b{font-size:20px;font-family:"Iowan Old Style",Palatino,Georgia,serif}
.mode{display:flex;gap:8px;margin-top:12px}.mode span{flex:1;text-align:center;padding:10px;border-radius:999px;border:1px solid #27436e;font-size:13px;color:#a9bcd6}.mode .sel{border-color:#8ab4ff;color:#b9d2ff;background:rgba(138,180,255,.12)}
"""

pager = lambda i, n: '<div class="pager">' + "".join(f'<i class="{"on" if k==i else ""}"></i>' for k in range(n)) + '</div>'
dock = lambda t: f'<div class="dock"><span>≡</span><span>↻</span><span>☰</span><span>◉</span><span>⛶</span><span>i</span><span>▽</span><small>{t}</small></div>'
sc = lambda v: f"{v:.1f}"
n_ab = len(above)

a = f'''<figure><div class="phone"><div class="top"><div class="kick">Thursday · Dec 4</div><h1>{min(n_ab,9)} things mattered</h1>
<p class="sub">Drag either line to set what matters to you.</p></div>
<div class="fieldwrap">{field(selected=sel)}</div>
<div class="reel"><span class="pill" style="color:{col(sel)}">{html.escape(sel["domains"][0])}</span><h2>{html.escape(sel["headline"])}</h2>
<div style="font-size:12px;color:#a9bcd6">Scale {sc(sel["scale"])} · Permanence {sc(sel["permanence"])} · {sel["outlet_count"]} outlets</div>
<div class="row">{pager(2, 8)}<span>Swipe · tap to read</span></div></div>{dock("Updated 6:52 AM · Next about 12:17 PM")}</div>
<figcaption><b>Two bars, and no tiny targets.</b> The cleared area is now a quadrant. Two big grips set the bars. The caption card shows one full headline at a time, cycling slowly on its own; the matching dot glows. Swipe the card to browse, tap it to read. Dots are optional.</figcaption></figure>'''

b = f'''<figure><div class="phone"><div class="top"><div class="kick">Thursday · Dec 4</div><h1>{min(n_ab,9)} things mattered</h1>
<p class="sub">Drag either line to set what matters to you.</p></div>
<div class="fieldwrap">{field(selected=sel)}</div>
<div class="reel"><span class="pill" style="color:{col(sel)}">{html.escape(sel["domains"][0])}</span><h2>{html.escape(sel["headline"])}</h2></div>
<div class="dim"></div>
<div class="pointer" style="left:36px;top:196px">Scale bar</div><div class="pointer" style="left:190px;top:515px">Permanence bar</div>
<div class="coach"><h3>Two lines are your bar</h3><p>Stories in the bright corner clear both. Drag a line to care more about reach, or more about staying power. Both start at 5.5.</p>
<div class="nav"><span class="skip">Skip</span>{pager(1,3)}<span class="next">Next</span></div></div>{dock("")}</div>
<figcaption><b>First-use coach.</b> Three short steps, shown once, replayable from Settings: 1 each dot is a story; 2 two lines are your bar (this screen); 3 the card below cycles through what cleared it. Every step points at the real control.</figcaption></figure>'''

c = f'''<figure><div class="phone"><div class="top"><div class="kick">Settings</div><h1>Your bars</h1></div>
<div class="set"><p class="hint">A story has to clear both. Start at 5.5 and move only if you want more or less of one kind.</p>
<div class="sl"><span>Scale · how many people it touches</span><b>5.5</b></div><div class="rail"><i style="width:55%"></i><u style="left:55%"></u></div>
<div class="sl"><span>Permanence · how long it lasts</span><b>5.5</b></div><div class="rail"><i style="width:55%"></i><u style="left:55%"></u></div>
<div class="count"><b>About {perday:.0f} stories a day</b><br>at these bars, from the last {days} days. Drag to see it change.</div></div>
<div class="set"><h4>Your field</h4><p class="hint">How the day is shown.</p><div class="mode"><span class="sel">Field</span><span>List</span><span>Cards</span></div>
<div class="mode" style="margin-top:8px"><span class="sel">Cycle headlines</span><span>Hold still</span></div><p class="hint" style="margin:10px 0 0">Reduced motion turns cycling off by itself.</p></div>{dock("")}</div>
<figcaption><b>The same bars as sliders.</b> The accessible, precise way: big 44px handles, a live count so the cost of a change is visible, and a plain List or Cards mode for readers who prefer no field at all.</figcaption></figure>'''

Path("design/mockups/mockups2.html").write_text(f'<!doctype html><meta charset="utf-8"><title>Round 2</title><style>{CSS}</style><div class="stage">{a}{b}{c}</div>', encoding="utf-8")
