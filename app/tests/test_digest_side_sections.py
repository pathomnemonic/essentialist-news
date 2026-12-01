"""Digest side feed sections (2026-12-01): the option renders, the
loader reads the published lane files, and a stored region value
can never name a path outside the side data directory."""

from pipeline import digest_send
from pipeline.digest import UserPreferences
from pipeline.email_template import render_digest_email


def _prefs(**kw):
    base = dict(user_id="u1")
    base.update(kw)
    return UserPreferences(**base)


def test_sections_load_from_published_files(tmp_path, monkeypatch):
    side = tmp_path / "side"
    (side / "local").mkdir(parents=True)
    (side / "ideas-live.json").write_text(
        '{"items": [{"headline": "An essay", "url": "https://x.example/e",'
        ' "source": "A Blog", "why": "Broke out"}]}',
        encoding="utf-8",
    )
    (side / "local" / "tucson-az.live.json").write_text(
        '{"items": [{"headline": "A local story", "url": "https://y.example/s",'
        ' "source": "KVOA", "why": "Covered by 4 outlets around Tucson"}]}',
        encoding="utf-8",
    )
    monkeypatch.setattr(digest_send, "WEB_DATA", tmp_path)
    prefs = _prefs(
        digest_include_local=True, digest_include_ideas=True,
        local_region="tucson-az",
    )
    sections = digest_send.side_sections_for(prefs)
    assert [s["lane"] for s in sections] == ["local", "ideas"]
    assert sections[0]["items"][0]["headline"] == "A local story"
    assert sections[1]["items"][0]["headline"] == "An essay"


def test_sections_off_by_default_and_region_validated(tmp_path, monkeypatch):
    monkeypatch.setattr(digest_send, "WEB_DATA", tmp_path)
    assert digest_send.side_sections_for(_prefs()) == []
    hostile = _prefs(digest_include_local=True, local_region="../feed")
    assert digest_send.side_sections_for(hostile) == []
    missing = _prefs(digest_include_local=True, local_region="nowhere-zz")
    assert digest_send.side_sections_for(missing) == []


def test_email_renders_side_sections_with_badges():
    sections = [{
        "lane": "local", "title": "Local",
        "items": [{
            "headline": "Council approves the plan",
            "url": "https://example.com/story",
            "source": "KVOA", "summary": "A summary.",
            "why": "Covered by 5 outlets around Tucson",
        }],
    }]
    _, html, text = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=[], updates=[], closest=[], side_sections=sections,
    )
    assert "Council approves the plan" in html
    assert ">Local<" in html  # the lane badge
    assert "[Local] Council approves the plan" in text
    assert "Covered by 5 outlets around Tucson" in text
