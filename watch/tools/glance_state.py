"""Reference implementation of the watch glance state machine.

The Swift and Kotlin clients port this function and must reproduce
watch/fixtures/state-vectors.json exactly. It decides what a wrist surface
shows for a given glance document and clock; it draws nothing.
"""

from datetime import datetime, timezone

SUPPORTED_SCHEMA = 1
DEFAULT_STALE_HOURS = 12
DEFAULT_HIDE_HOURS = 36
SKEW_TOLERANCE_HOURS = 1

# The exact words, so both platforms say the same thing.
COPY = {
    "quiet": "Nothing today",
    "hidden": "Out of date",
    "hidden_sub": "Open Essentialist on your phone.",
    "unavailable": "Can't reach Essentialist",
    "unsupported": "Update Essentialist",
}


def _parse(ts):
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def stale_label(age_hours):
    if age_hours < DEFAULT_STALE_HOURS:
        return None
    if age_hours < 24:
        return f"Updated {int(age_hours)} hours ago"
    return "Updated yesterday"


def evaluate(doc, now):
    """Return {state, pages, label}. now is an aware datetime."""
    unavailable = {"state": "unavailable", "pages": 0, "label": COPY["unavailable"]}
    if not isinstance(doc, dict):
        return unavailable
    schema = doc.get("schema")
    if isinstance(schema, int) and not isinstance(schema, bool) and schema > SUPPORTED_SCHEMA:
        return {"state": "unsupported", "pages": 0, "label": COPY["unsupported"]}
    if schema != SUPPORTED_SCHEMA or doc.get("fixture") is True:
        return unavailable
    generated = _parse(doc.get("generated_at"))
    if generated is None:
        return unavailable
    hints = doc.get("hints") if isinstance(doc.get("hints"), dict) else {}
    stale_after = hints.get("stale_after_hours", DEFAULT_STALE_HOURS)
    hide_after = hints.get("hide_after_hours", DEFAULT_HIDE_HOURS)
    age = (now - generated).total_seconds() / 3600
    if age < -SKEW_TOLERANCE_HOURS:
        return unavailable
    age = max(age, 0.0)
    if age >= hide_after:
        return {"state": "hidden", "pages": 0, "label": COPY["hidden"]}
    stories = doc.get("stories") if isinstance(doc.get("stories"), list) else []
    label = stale_label(age) if age >= stale_after else None
    if not stories:
        return {"state": "quiet", "pages": 0, "label": label}
    return {"state": "stories", "pages": min(len(stories), 3), "label": label}
