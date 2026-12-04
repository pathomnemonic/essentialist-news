"""The added color schemes: every text pair AA, ids consistent, rollback intact."""
import re
from pathlib import Path

WEB = Path(__file__).resolve().parents[2] / "web"
CSS = (WEB / "css" / "schemes-extra.css").read_text(encoding="utf-8")
CONFIG = (WEB / "js" / "config.js").read_text(encoding="utf-8")


def lum(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    hi, lo = sorted([lum(a), lum(b)], reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def blocks():
    for m in re.finditer(r"^(\[[^{]+?\])\s*\{(.*?)\}", CSS, re.M | re.S):
        yield m.group(1), dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})", m.group(2)))


def test_every_scheme_has_light_and_dark_blocks_and_is_registered():
    sels = [s for s, _ in blocks()]
    ids = {re.search(r'data-scheme="(\w+)"', s).group(1) for s in sels}
    assert len(ids) == 5 and len(sels) == 10
    for i in ids:
        assert f'id: "{i}"' in CONFIG


def test_all_text_pairs_meet_aa():
    for sel, v in blocks():
        for fg, bg in [("ink", "bg"), ("ink", "surface"), ("muted", "bg"),
                       ("muted", "surface"), ("accent", "bg"),
                       ("accent-strong", "accent-soft"), ("accent-ink", "accent")]:
            assert ratio(v[fg], v[bg]) >= 4.5, (sel, fg, bg, ratio(v[fg], v[bg]))


def test_refresh_layer_is_fully_scoped_for_rollback():
    css = (WEB / "css" / "refresh.css").read_text(encoding="utf-8")
    body = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for sel in re.findall(r"([^{}]+)\{", body):
        for part in sel.split(","):
            part = part.strip()
            if part.startswith("@") or not part:
                continue
            assert 'data-ui="classic"' in part or part.startswith(".scheme") or part.startswith(".sp-"), part
