#!/usr/bin/env python3
"""Build the per outlet breakdown files the why page fetches.

The why page (bias.html, js/bias-breakdown.js) renders one
outlet's breakdown from data/bias-breakdowns/<feed id>.json.
The ratings file (data/bias-ratings.json) is the publication of
record: every rated outlet belongs there first. The Dec 2, 2026
publication grew the ratings file from 10 to 168 outlets but
never wrote the breakdown files for the 158 new ones, so their
why pages fell into the "no breakdown published" state even
though the outlets are rated (and many records even carry a
"breakdown" pointer at the missing file).

This tool closes that gap from the ratings record's own fields
only, nothing invented:

- the verdict half (outlet, rating, position, agreement,
  country frame, date, cycle, opinion note) copies across;
- the aggregation sentence is assembled mechanically from the
  record's panel calls where a panel is recorded, plus the
  record's own note where one exists (the split round notes);
- the record's evidence_basis paragraph is carried as the
  breakdown's evidence summary (the js/bias.js evidence mapper
  renders it under its own title).

Per rater cited reasons exist only for the pilot outlets; this
tool never fabricates them, so generated files carry no raters
list and the page simply shows no rater section, the same
honest absence the format already allows for missing sections.

Existing breakdown files are never overwritten. Run from the
web/ directory:  python3 tools/build_breakdowns.py
"""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
RATINGS = os.path.join(WEB, "data", "bias-ratings.json")
OUT_DIR = os.path.join(WEB, "data", "bias-breakdowns")


def fmt_pos(position):
    return "(%+d)" % position


def aggregation_for(rec):
    parts = []
    panel = rec.get("panel")
    if isinstance(panel, dict) and panel:
        calls = []
        for model, call in panel.items():
            if "position" in call:
                text = "%s rated it %s %s" % (
                    model,
                    call.get("rating"),
                    fmt_pos(call["position"]),
                )
            else:
                # A call with no position is an abstention, not a
                # rating: the evidence round's "Insufficient
                # evidence" answers are recorded this way.
                text = "%s answered %s" % (model, call.get("rating"))
            if call.get("confidence"):
                text += " with %s confidence" % call["confidence"]
            calls.append(text)
        parts.append(" and ".join(calls) + ".")
        if rec.get("status") == "provisional":
            # A provisional rating (owner ruling, 2026-12-03):
            # published rather than held, and marked as resting
            # on less than a settled panel. The sentence says
            # which shape it is, mechanically, from the record's
            # own agreement state.
            if rec["agreement"] == "Split":
                parts.append(
                    "The published rating is %s %s, the midpoint "
                    "of the raters' two calls, published as "
                    "provisional because the raters disagreed, "
                    "with agreement state %s."
                    % (rec["rating"], fmt_pos(rec["position"]),
                       rec["agreement"])
                )
            else:
                parts.append(
                    "The published rating is %s %s, one rater's "
                    "call, published as provisional because the "
                    "other rater could not rate the outlet from "
                    "the evidence available, with agreement "
                    "state %s."
                    % (rec["rating"], fmt_pos(rec["position"]),
                       rec["agreement"])
                )
        elif rec["rating"] == "Apolitical":
            parts.append(
                "The published rating is Apolitical: the outlet "
                "sits off the left right scale rather than on it, "
                "with agreement state %s." % rec["agreement"]
            )
        else:
            parts.append(
                "The published rating is %s %s, the panel's settled "
                "position, with agreement state %s."
                % (rec["rating"], fmt_pos(rec["position"]), rec["agreement"])
            )
    if rec.get("note"):
        parts.append(rec["note"])
    return " ".join(parts) if parts else None


def build(feed_id, rec, scale):
    if not rec.get("outlet") or not rec.get("rating"):
        raise ValueError("%s: missing outlet or rating" % feed_id)
    position = rec.get("position")
    if rec["rating"] == "Apolitical":
        # Off the scale (owner ruling, 2026-12-02): the position
        # is null by schema, and no scale label check applies.
        if position is not None:
            raise ValueError(
                "%s: Apolitical position is not null" % feed_id
            )
    else:
        if not isinstance(position, int):
            raise ValueError("%s: position is not an integer" % feed_id)
        if scale.get(str(position)) != rec["rating"]:
            raise ValueError(
                "%s: label %r does not match scale position %d"
                % (feed_id, rec["rating"], position)
            )
    if not rec.get("agreement"):
        raise ValueError("%s: missing agreement" % feed_id)
    out = {
        "outlet": rec["outlet"],
        "feed_id": feed_id,
        "rating": rec["rating"],
        "position": position,
        "agreement": rec["agreement"],
        "country_frame": rec.get("country_frame"),
        **({"status": rec["status"]} if rec.get("status") else {}),
        "date_rated": rec.get("date_rated"),
        "cycle": rec.get("cycle"),
    }
    if rec.get("opinion_note"):
        out["opinion_note"] = rec["opinion_note"]
    aggregation = aggregation_for(rec)
    if aggregation:
        out["aggregation"] = aggregation
    if rec.get("evidence_basis"):
        out["evidence"] = {"evidence_basis": rec["evidence_basis"]}
    return out


def main():
    with open(RATINGS, encoding="utf-8") as fh:
        data = json.load(fh)
    scale = data.get("scale") or {}
    ratings = data.get("ratings") or {}
    written, skipped = [], []
    for feed_id in sorted(ratings):
        path = os.path.join(OUT_DIR, feed_id + ".json")
        if os.path.exists(path):
            skipped.append(feed_id)
            continue
        breakdown = build(feed_id, ratings[feed_id], scale)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(breakdown, fh, indent=4, ensure_ascii=False)
            fh.write("\n")
        written.append(feed_id)
    print("wrote %d breakdown files; %d already existed"
          % (len(written), len(skipped)))
    for feed_id in written:
        print("  +", feed_id)
    return 0


if __name__ == "__main__":
    sys.exit(main())
