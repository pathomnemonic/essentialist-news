"""The newsletter renderer: design tokens, honest states, no clipping."""

from src.pipeline.email_template import (
    DOMAINS,
    heat_band,
    primary_link,
    render_digest_email,
    score_text,
)


def _event(**over):
    ev = {
        "id": "e1",
        "headline": "A headline that runs long enough to wrap twice on a phone",
        "consensus_summary": "The short telling of the story.",
        "sources_differ": [{"type": "framing", "text": "Outlets split on motive."}],
        "domains": ["Geopolitics"],
        "subtopics": ["Diplomacy"],
        "composite": 7.0,
        "source_count": 29,
        "sources": ["BBC World", "Reuters"],
        "links": [
            {"source": "Blog", "url": "https://blog.example/x", "tier": 3},
            {"source": "Reuters", "url": "https://reuters.example/story", "tier": 1},
        ],
    }
    ev.update(over)
    return ev


def _render(stories, updates=None, bar=5.5, closest=None):
    return render_digest_email(
        product="Essentialist News",
        bar=bar,
        period_label="Monday, December 1, 2026",
        stories=stories,
        updates=updates or [],
        closest=closest or [],
    )


def test_heat_bands_match_the_web_tiles():
    # web/js/cards.js: >=8 red, >=7 orange, >=6 amber, >=5 yellow,
    # >=4 lime, else green.
    assert heat_band(8.5) == "red"
    assert heat_band(8.0) == "red"
    assert heat_band(7.0) == "orange"
    assert heat_band(6.5) == "amber"
    assert heat_band(5.5) == "yellow"
    assert heat_band(4.2) == "lime"
    assert heat_band(3.9) == "green"
    assert heat_band(0.5) == "green"


def test_score_text_matches_the_web_tile():
    assert score_text(7.0) == "7"
    assert score_text(6.5) == "6.5"
    assert score_text(5.25) == "5.2"


def test_every_domain_has_a_color_family():
    for name in (
        "Geopolitics", "Science & Medicine", "AI & Technology",
        "Macroeconomics", "Climate & Energy", "Policy & Law",
    ):
        assert name in DOMAINS


def test_story_block_carries_the_ideal_order():
    _, html, text = _render([_event()])
    # Score tile in its heat color, subject in its subject color,
    # headline in full, telling, the differ line, the source link.
    assert "#f8cfae" in html  # 7.0 is the orange band's light bg
    assert "#5b4bc0" in html  # Geopolitics subject color
    assert "A headline that runs long enough to wrap twice on a phone" in html
    assert "The short telling of the story." in html
    assert "Where sources differ." in html
    assert "Outlets split on motive." in html
    assert "https://reuters.example/story" in html  # best tier wins
    assert "Read at Reuters" in html
    assert "29 sources" in html
    # The plain text part mirrors the same content.
    assert "A headline that runs long enough" in text
    assert "https://reuters.example/story" in text


def test_headline_is_never_truncated_or_ellipsized():
    long = "word " * 40 + "ending"
    _, html, _ = _render([_event(headline=long.strip())])
    assert long.strip() in html
    assert "&hellip;" not in html and "…" not in html


def test_quiet_day_is_honest_and_unpadded():
    subject, html, text = _render([])
    assert subject == "Essentialist News: a quiet day at your bar"
    assert "Nothing cleared your bar." in html
    assert "silence over noise" in html
    assert "Nothing cleared your bar." in text
    # No story furniture leaks into the quiet state.
    assert "Cleared your bar</div>" not in html


def test_updates_ride_after_the_stories():
    update = {
        "title": "The Nvidia leadership reversal",
        "status": "Developing",
        "headline": "The CEO faces Congress",
        "summary": "What moved, in one telling.",
        "url": "https://example.com/latest",
    }
    subject, html, _ = _render([_event()], updates=[update])
    assert subject == "Essentialist News: 2 stories cleared your bar"
    assert html.index("Cleared your bar") < html.index("Stories you follow")
    assert "The Nvidia leadership reversal" in html
    assert "Developing" in html
    assert "Read the latest" in html


def test_updates_alone_still_send_a_real_subject():
    subject, html, _ = _render([], updates=[{"title": "Arcs", "status": "Resolved"}])
    assert subject == "Essentialist News: stories you follow moved"
    assert "Nothing cleared your bar." not in html  # updates exist; not the quiet state


def test_footer_names_the_unsubscribe_path():
    _, html, text = _render([_event()])
    assert "digest.html" in html
    assert "Unsubscribe" in html
    assert "turning off Email digests" in html
    assert "Digest settings or unsubscribe" in text


def test_html_is_table_based_with_inline_styles():
    _, html, _ = _render([_event()])
    assert 'role="presentation"' in html
    assert "style=" in html
    assert "<img" not in html  # color and type carry the design


def test_primary_link_prefers_the_best_tier():
    link = primary_link(_event())
    assert link["source"] == "Reuters"
    assert primary_link({"links": []}) is None
    assert primary_link({}) is None


def test_escaping_keeps_data_inert():
    _, html, _ = _render([_event(headline='A <script>alert(1)</script> "title"')])
    assert "<script>alert(1)</script>" not in html
    assert "&lt;script&gt;" in html


def test_closest_section_is_labeled_and_never_called_cleared():
    below = _event(id="c1", headline="Almost made it", composite=5.0)
    subject, html, text = _render([_event()], closest=[below])
    assert "Closest to your bar" in html
    assert "CLOSEST TO YOUR BAR" in text
    # The below bar story carries its score and its shortfall.
    assert "Below your bar" in html
    assert "scored 5" in html
    assert "0.5 under your bar of 5.5" in html
    assert "Below your bar" in text
    # The cleared count stays the cleared count: one story, and the
    # closest story is nowhere described as cleared.
    assert "1 story" in subject
    assert html.index("Cleared your bar") < html.index("Closest to your bar")


def test_nothing_cleared_opens_plainly_and_the_body_is_the_closest():
    below = [
        _event(id="c1", headline="Top of the shortfall", composite=5.2),
        _event(id="c2", headline="Second closest", composite=4.8),
    ]
    subject, html, text = _render([], closest=below)
    assert subject == "Essentialist News: nothing cleared your bar"
    assert "Nothing cleared your bar." in html
    assert "Top of the shortfall" in html
    assert "Second closest" in text
    # No cleared section exists to mistake the closest for.
    assert "Cleared your bar</div>" not in html
    # The old quiet day body is not what a nothing cleared digest is.
    assert "silence over noise" not in html


def test_grouped_format_headings_by_subject():
    stories = [
        {"headline": "World story", "composite": 8.0,
         "domains": ["World"], "consensus_summary": "s",
         "links": [{"source": "Reuters", "url": "https://x", "tier": 1}]},
        {"headline": "Science story", "composite": 7.0,
         "domains": ["Science"], "consensus_summary": "s",
         "links": [{"source": "AP", "url": "https://y", "tier": 1}]},
        {"headline": "Second world story", "composite": 6.0,
         "domains": ["World"], "consensus_summary": "s",
         "links": [{"source": "AP", "url": "https://z", "tier": 1}]},
    ]
    _, html, text = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=stories, updates=[], grouped=True)
    assert html.count(">World<") >= 1
    assert html.count(">Science<") >= 1
    assert "WORLD" in text and "SCIENCE" in text
    _, html2, _ = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=stories, updates=[], grouped=False)
    assert ">Science<" not in html2


def test_background_choice_recolors_the_digest():
    from src.pipeline.email_template import BACKGROUNDS

    stories = [
        {"headline": "A story", "composite": 8.0,
         "domains": ["World"], "consensus_summary": "s",
         "links": [{"source": "Reuters", "url": "https://x", "tier": 1}]},
    ]
    _, plain, _ = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=stories, updates=[])
    assert BACKGROUNDS["dusk"]["BG"] in plain
    _, paper, _ = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=stories, updates=[], background="paper")
    assert BACKGROUNDS["paper"]["BG"] in paper
    assert BACKGROUNDS["paper"]["INK"] in paper
    assert BACKGROUNDS["dusk"]["BG"] not in paper
    # Porcelain's background is Dusk's surface white: the swap must
    # not then recolor the page ground with the surface value.
    _, porc, _ = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=stories, updates=[], background="porcelain")
    assert 'background:#ffffff' in porc.replace(" ", "")
    # Unknown names fall back to Dusk, byte for byte.
    _, bogus, _ = render_digest_email(
        product="Essentialist News", bar=5.5, period_label="today",
        stories=stories, updates=[], background="neon")
    assert bogus == plain
