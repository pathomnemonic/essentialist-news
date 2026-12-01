"""The digest email itself: one renderer for the newsletter.

Pure functions, no IO. ``render_digest_email`` takes the reader's bar,
a period label, the stories that cleared the bar, and any followed
story updates, and returns (subject, html, text).

Design: the app's own language, carried by color and type alone (no
images). The tokens below mirror web/css/styles.css (Dusk, light and
dark) and the score heat bands mirror web/js/cards.js exactly:
under 4 green, 4s lime, 5s yellow, 6s amber, 7s orange, 8+ red.
Subject colors are the six --dom-* families. If the web tokens move,
move these in step.

Email mechanics: table layout, inline styles carry the light design,
and a small <style> block adds prefers-color-scheme dark overrides
and narrow screen padding as progressive enhancement for the clients
that honor them. Headlines are never truncated, here least of all.
"""

from __future__ import annotations

import html as _html

SITE_BASE = "https://pathomnemonic.github.io/essentialist-news/"

SERIF = "Georgia, 'Times New Roman', serif"
SANS = "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

# Light (Dusk) tokens, web/css/styles.css :root.
BG = "#edf3fa"
SURFACE = "#ffffff"
INK = "#1c2b3a"
MUTED = "#52687f"
BORDER = "#d3e0ef"
ACCENT = "#2565c7"
ACCENT_STRONG = "#1d4fa3"
ACCENT_SOFT = "#dce8f7"
FOOTER_INK = "#556c84"
DIFF_BG = "#f2f7fd"

# Score heat bands: (band name, light bg, light ink, dark bg, dark ink).
HEAT = {
    "green": ("#d9ecd2", "#2e6b1e", "#1e4020", "#9ed48a"),
    "lime": ("#e6efc3", "#4d6b12", "#33420f", "#c4dd7e"),
    "yellow": ("#f7e8b0", "#6e5410", "#4a3d0d", "#ecd06a"),
    "amber": ("#f8ddae", "#7a4d0e", "#4f3608", "#f0b95e"),
    "orange": ("#f8cfae", "#83420c", "#552a08", "#f59e5c"),
    "red": ("#f6c8c0", "#8c2b1d", "#571f16", "#f08a76"),
}

# Subject families: (light color, light soft, dark color, dark soft).
DOMAINS = {
    "Geopolitics": ("#5b4bc0", "#e4e0f7", "#b3a5f5", "#2a2350"),
    "Science & Medicine": ("#177a4c", "#d8efe2", "#6fd3a2", "#123527"),
    "AI & Technology": ("#1d4fa3", "#dce8f7", "#8ab4ff", "#1c3560"),
    "Macroeconomics": ("#8a5d0d", "#f3e6c8", "#e8c56a", "#3d2f0c"),
    "Climate & Energy": ("#0e7490", "#d2edf5", "#4fd2e8", "#0d3542"),
    "Policy & Law": ("#9d2c6b", "#f6dce9", "#eda0c8", "#3d1a2e"),
}


def heat_band(composite: float) -> str:
    """The web tile's bands, verbatim from web/js/cards.js."""
    if composite >= 8:
        return "red"
    if composite >= 7:
        return "orange"
    if composite >= 6:
        return "amber"
    if composite >= 5:
        return "yellow"
    if composite >= 4:
        return "lime"
    return "green"


def score_text(composite: float) -> str:
    """The tile's number the way the web renders it: 7, 6.5, 5.2."""
    return f"{round(float(composite), 1):g}"


def _esc(value) -> str:
    return _html.escape(str(value if value is not None else ""), quote=True)


def primary_link(event: dict) -> dict | None:
    """The story's lead source link: best tier first, as published."""
    links = [l for l in (event.get("links") or []) if l.get("url")]
    if not links:
        return None
    return sorted(links, key=lambda l: l.get("tier") or 99)[0]


def _domain_class(domain: str) -> str:
    return "dom-" + domain.lower().replace(" & ", "-").replace(" ", "-")


def _subject_line(event: dict) -> tuple[str, str]:
    """(css class, visible text) for a story's subject line."""
    domains = [d for d in (event.get("domains") or []) if d in DOMAINS]
    subs = [s for s in (event.get("subtopics") or [])][:1]
    text = " · ".join(domains + subs)
    cls = _domain_class(domains[0]) if domains else ""
    return cls, text


def _below_bar_label(event: dict, bar: float) -> str:
    """The honest label a below bar story carries, in the email and
    in the reader's face: its score, and how far short it fell."""
    score = float(event.get("composite") or 0)
    gap = round(bar - score, 1)
    return (
        f"Below your bar · scored {score_text(score)} · "
        f"{score_text(gap)} under your bar of {score_text(bar)}"
    )


def _story_html(event: dict, below_bar_of: float | None = None) -> str:
    band = heat_band(float(event.get("composite") or 0))
    bg, ink, _, _ = HEAT[band]
    cls, subject = _subject_line(event)
    known = [d for d in (event.get("domains") or []) if d in DOMAINS]
    color = DOMAINS[known[0]][0] if known else ACCENT_STRONG
    link = primary_link(event)
    parts = [
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">',
        "<tr>",
        # Score tile.
        f'<td width="58" valign="top" style="padding:2px 0 0 0;">'
        f'<div class="tile heat-{band}" style="width:46px;height:46px;'
        f"border-radius:12px;background:{bg};color:{ink};"
        f"font-family:{SERIF};font-size:19px;font-weight:700;"
        f'line-height:46px;text-align:center;">'
        f"{_esc(score_text(event.get('composite') or 0))}</div></td>",
        '<td valign="top" style="padding:0;">',
    ]
    if subject:
        parts.append(
            f'<div class="{cls}" style="font-family:{SANS};font-size:11px;'
            f"font-weight:700;letter-spacing:1.2px;text-transform:uppercase;"
            f'color:{color};padding:0 0 5px 0;">{_esc(subject)}</div>'
        )
    parts.append(
        f'<div style="font-family:{SERIF};font-size:19px;line-height:1.35;'
        f'color:{INK};font-weight:700;padding:0 0 7px 0;">'
        f"{_esc(event.get('headline'))}</div>"
    )
    if below_bar_of is not None:
        # A below bar story is labeled where it stands, never
        # dressed as cleared: a bordered pill under the headline.
        parts.append(
            f'<div style="padding:0 0 9px 0;"><span style="display:inline-block;'
            f"border:1px solid {MUTED};border-radius:999px;"
            f"font-family:{SANS};font-size:11.5px;font-weight:700;"
            f'color:{MUTED};padding:3px 10px;">'
            f"{_esc(_below_bar_label(event, below_bar_of))}</span></div>"
        )
    summary = event.get("consensus_summary")
    if summary:
        parts.append(
            f'<div style="font-family:{SANS};font-size:14.5px;line-height:1.6;'
            f'color:{INK};padding:0 0 9px 0;">{_esc(summary)}</div>'
        )
    differ = (event.get("sources_differ") or [None])[0]
    if differ and differ.get("text"):
        parts.append(
            f'<div class="diffbox" style="background:{DIFF_BG};'
            f"border-left:3px solid {ACCENT};border-radius:0 8px 8px 0;"
            f'padding:8px 12px;margin:0 0 10px 0;">'
            f'<span style="font-family:{SANS};font-size:13px;line-height:1.55;'
            f'color:{MUTED};"><span style="color:{ACCENT_STRONG};'
            f'font-weight:700;">Where sources differ.</span> '
            f"{_esc(differ['text'])}</span></div>"
        )
    meta = []
    count = event.get("source_count") or len(event.get("sources") or [])
    if count:
        meta.append(f"{count} source{'s' if count != 1 else ''}")
    if link:
        meta.append(
            f'<a href="{_esc(link["url"])}" style="color:{ACCENT_STRONG};'
            f'text-decoration:none;font-weight:600;">Read at '
            f"{_esc(link.get('source') or 'the source')} &rarr;</a>"
        )
    if meta:
        parts.append(
            f'<div style="font-family:{SANS};font-size:13px;color:{MUTED};">'
            + ' &nbsp;·&nbsp; '.join(meta)
            + "</div>"
        )
    parts.append("</td></tr></table>")
    return "".join(parts)


def _update_html(update: dict) -> str:
    status = update.get("status") or "Developing"
    parts = [
        f'<div class="arcpanel" style="background:{ACCENT_SOFT};'
        f'border-radius:14px;padding:16px 18px;">',
        f'<span style="display:inline-block;background:{SURFACE};'
        f"color:{ACCENT_STRONG};font-family:{SANS};font-size:11px;"
        f"font-weight:700;letter-spacing:1px;text-transform:uppercase;"
        f'border-radius:999px;padding:3px 10px;">{_esc(status)}</span>',
        f'<div style="font-family:{SERIF};font-size:16.5px;font-weight:700;'
        f'color:{INK};padding:9px 0 4px 0;">{_esc(update.get("title"))}</div>',
    ]
    if update.get("headline"):
        parts.append(
            f'<div style="font-family:{SANS};font-size:14.5px;line-height:1.55;'
            f'color:{INK};font-weight:600;padding:0 0 4px 0;">'
            f"{_esc(update['headline'])}</div>"
        )
    if update.get("summary"):
        parts.append(
            f'<div style="font-family:{SANS};font-size:14px;line-height:1.6;'
            f'color:{INK};padding:0 0 8px 0;">{_esc(update["summary"])}</div>'
        )
    if update.get("url"):
        parts.append(
            f'<a href="{_esc(update["url"])}" style="font-family:{SANS};'
            f"font-size:13px;color:{ACCENT_STRONG};font-weight:600;"
            f'text-decoration:none;">Read the latest &rarr;</a>'
        )
    parts.append("</div>")
    return "".join(parts)


def _dark_css() -> str:
    rules = [
        "@media (prefers-color-scheme: dark) {",
        f".bgcell {{ background:#0b1e3f !important; }}",
        f".card {{ background:#152c52 !important; border-color:#27436e !important; }}",
        f".ink {{ color:#edf3fc !important; }}",
        f".muted {{ color:#a9bcd6 !important; }}",
        f".divider {{ border-color:#27436e !important; }}",
        f".diffbox {{ background:#1c3560 !important; }}",
        f".arcpanel {{ background:#1c3560 !important; }}",
        f".footerink {{ color:#8fa8c4 !important; }}",
    ]
    for band, (_, _, dbg, dink) in HEAT.items():
        rules.append(
            f".heat-{band} {{ background:{dbg} !important; color:{dink} !important; }}"
        )
    for domain, (_, _, dcolor, _) in DOMAINS.items():
        rules.append(f".{_domain_class(domain)} {{ color:{dcolor} !important; }}")
    rules.append("}")
    rules.append(
        "@media only screen and (max-width: 640px) {"
        " .cardpad { padding:26px 20px 22px !important; }"
        " .wordmark { font-size:24px !important; } }"
    )
    return "".join(rules)


def _event_domain(event: dict) -> str | None:
    domains = event.get("domains") or []
    return domains[0] if domains else None


def render_digest_email(
    *,
    product: str,
    bar: float,
    period_label: str,
    stories: list[dict],
    updates: list[dict],
    site_base: str = SITE_BASE,
    grouped: bool = False,
) -> tuple[str, str, str]:
    """(subject, html, text) for one reader's digest."""
    total = len(stories) + len(updates)
    if stories:
        noun = "story" if total == 1 else "stories"
        subject = f"{product}: {total} {noun} cleared your bar"
    elif updates:
        subject = f"{product}: stories you follow moved"
    else:
        subject = f"{product}: a quiet day at your bar"

    digest_url = site_base + "digest.html"
    h: list[str] = []
    h.append(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<meta name="color-scheme" content="light dark">'
        f"<title>{_esc(subject)}</title>"
        f"<style>{_dark_css()}</style></head>"
        f'<body style="margin:0;padding:0;background:{BG};">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'class="bgcell" style="background:{BG};">'
        '<tr><td align="center" style="padding:28px 12px 34px 12px;">'
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" '
        'style="width:100%;max-width:600px;">'
        "<tr><td class=\"card\" style=\"background:" + SURFACE + ";"
        f"border:1px solid {BORDER};border-radius:18px;\">"
        '<div class="cardpad" style="padding:34px 38px 28px 38px;">'
    )
    # Wordmark.
    h.append(
        f'<div class="wordmark ink" style="font-family:{SERIF};font-size:27px;'
        f'font-weight:700;color:{INK};line-height:1.15;">{_esc(product)}</div>'
        f'<div style="width:46px;height:3px;background:{ACCENT};'
        'border-radius:2px;margin:11px 0 13px 0;font-size:0;line-height:0;">&nbsp;</div>'
    )
    # The quiet line: the reader's bar, the period, the count.
    if stories:
        cleared = (
            f"{len(stories)} {'story' if len(stories) == 1 else 'stories'}"
            " cleared it"
        )
    else:
        cleared = "nothing cleared it"
    h.append(
        f'<div class="muted" style="font-family:{SANS};font-size:13px;'
        f"color:{MUTED};padding:0 0 6px 0;\">Your bar is "
        f"{_esc(score_text(bar))} &nbsp;·&nbsp; {_esc(period_label)}"
        f" &nbsp;·&nbsp; {cleared}</div>"
    )
    if stories:
        h.append(
            f'<div style="font-family:{SANS};font-size:11px;font-weight:700;'
            f"letter-spacing:1.4px;text-transform:uppercase;color:{MUTED};"
            'padding:20px 0 4px 0;">Cleared your bar</div>'
        )
        last_domain = None
        for i, event in enumerate(stories):
            domain = _event_domain(event)
            new_group = grouped and domain and domain != last_domain
            if new_group:
                # Grouped format (iteration 21): a subject heading
                # opens each subject's stretch; the stories inside
                # keep their score order.
                h.append(
                    f'<div style="font-family:{SANS};font-size:12px;font-weight:700;'
                    f"letter-spacing:1px;text-transform:uppercase;color:{INK};"
                    f'padding:{"18px" if i else "12px"} 0 2px 0;">'
                    f"{_esc(domain)}</div>"
                )
                last_domain = domain
            elif i:
                h.append(
                    f'<div class="divider" style="border-top:1px solid {BORDER};'
                    'margin:20px 0;font-size:0;line-height:0;">&nbsp;</div>'
                )
            else:
                h.append('<div style="padding-top:12px;"></div>')
            h.append(_story_html(event))
    elif not updates:
        # The quiet day: honest, warm, never padded.
        h.append(
            '<div style="text-align:center;padding:30px 6px 14px 6px;">'
            f'<div class="ink" style="font-family:{SERIF};font-size:21px;'
            f'color:{INK};padding:0 0 9px 0;">Nothing cleared your bar.</div>'
            f'<div class="muted" style="font-family:{SANS};font-size:14.5px;'
            f"line-height:1.65;color:{MUTED};\">That is the digest working "
            "as promised: silence over noise. The feed was read, the bar "
            "held, and there was nothing worth your attention. When "
            "something clears it, it will be here.</div></div>"
        )
    if updates:
        h.append(
            f'<div style="font-family:{SANS};font-size:11px;font-weight:700;'
            f"letter-spacing:1.4px;text-transform:uppercase;color:{MUTED};"
            'padding:26px 0 12px 0;">Stories you follow</div>'
        )
        for i, update in enumerate(updates):
            if i:
                h.append('<div style="padding-top:12px;"></div>')
            h.append(_update_html(update))
    # Footer, inside the card's foot then the page foot.
    h.append(
        f'<div class="divider" style="border-top:1px solid {BORDER};'
        'margin:28px 0 0 0;padding:16px 0 0 0;">'
        f'<span class="muted" style="font-family:{SANS};font-size:12.5px;'
        f"line-height:1.6;color:{MUTED};\">Scores are significance, "
        "0 to 10: how much of the world a story touches, and how long "
        "it lasts.</span></div>"
        "</div></td></tr></table>"
        f'<div class="footerink" style="font-family:{SANS};font-size:12px;'
        f"line-height:1.7;color:{FOOTER_INK};text-align:center;"
        'padding:16px 8px 0 8px;max-width:600px;">'
        "You received this because email digests are on for your "
        f"{_esc(product)} account.<br>"
        f'<a href="{_esc(digest_url)}" style="color:{ACCENT_STRONG};">'
        "Digest settings</a> &nbsp;·&nbsp; "
        f'<a href="{_esc(digest_url)}" style="color:{ACCENT_STRONG};">'
        "Unsubscribe</a> by turning off Email digests there."
        "</div>"
        "</td></tr></table></body></html>"
    )
    html_out = "".join(h)
    text_out = _render_text(
        product=product, bar=bar, period_label=period_label,
        stories=stories, updates=updates, digest_url=digest_url,
        grouped=grouped,
    )
    return subject, html_out, text_out


def _render_text(*, product, bar, period_label, stories, updates, digest_url,
                 grouped=False):
    lines = [product, "=" * len(product), ""]
    lines.append(
        f"Your bar is {score_text(bar)} · {period_label} · "
        + (f"{len(stories)} cleared it" if stories else "nothing cleared it")
    )
    lines.append("")
    if stories:
        lines.append("CLEARED YOUR BAR")
        lines.append("")
        last_domain = None
        for event in stories:
            domain = _event_domain(event)
            if grouped and domain and domain != last_domain:
                lines.append(domain.upper())
                lines.append("")
                last_domain = domain
            _, subject = _subject_line(event)
            if subject:
                lines.append(subject.upper())
            lines.append(
                f"[{score_text(event.get('composite') or 0)}] "
                f"{event.get('headline') or ''}"
            )
            if event.get("consensus_summary"):
                lines.append(event["consensus_summary"])
            differ = (event.get("sources_differ") or [None])[0]
            if differ and differ.get("text"):
                lines.append(f"Where sources differ. {differ['text']}")
            link = primary_link(event)
            if link:
                lines.append(
                    f"Read at {link.get('source') or 'the source'}: {link['url']}"
                )
            lines.append("")
    elif not updates:
        lines.append("Nothing cleared your bar.")
        lines.append(
            "That is the digest working as promised: silence over noise. "
            "The feed was read, the bar held, and there was nothing worth "
            "your attention. When something clears it, it will be here."
        )
        lines.append("")
    if updates:
        lines.append("STORIES YOU FOLLOW")
        lines.append("")
        for update in updates:
            lines.append(f"[{update.get('status') or 'Developing'}] "
                         f"{update.get('title') or ''}")
            if update.get("headline"):
                lines.append(update["headline"])
            if update.get("summary"):
                lines.append(update["summary"])
            if update.get("url"):
                lines.append(f"Read the latest: {update['url']}")
            lines.append("")
    lines.append("Scores are significance, 0 to 10.")
    lines.append("")
    lines.append(
        f"You received this because email digests are on for your "
        f"{product} account."
    )
    lines.append(f"Digest settings or unsubscribe: {digest_url}")
    return "\n".join(lines)
