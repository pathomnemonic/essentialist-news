"""LLM provider abstraction: one strict JSON contract, three backends.

Every provider implements ``score_and_synthesize(payload) -> dict`` and the
result must pass ``validate_result``. The ScoringService adds pacing,
exponential backoff on 429s, a per-run call budget, a provider fallback
chain, and a file-backed pending queue: when the budget is gone or every
provider is down, clusters are queued to disk and scored on a later run
instead of being lost or guessed at.

No API keys are needed to import this module or to run the tests: the
FakeProvider implements the same contract deterministically.
"""

from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

from . import config


class ContractError(ValueError):
    """A provider returned JSON that violates the scoring contract."""


class RateLimitError(Exception):
    """Provider returned 429 / quota exhausted."""


class ProviderError(Exception):
    """Any other provider failure."""


_SECRET_QUERY = re.compile(
    r"([?&;](?:key|api_key|apikey|access_token|token)=)[^&\s\"')]+", re.I
)


def redact_secrets(text: str) -> str:
    """Blank credentials carried in URL query strings.

    Gemini takes its API key as a ?key= query parameter, so any error
    text that quotes the request URL would put the key in the run log,
    and this repository's logs are public. GitHub only masks the exact
    registered secret value, which this does not rely on.
    """
    return _SECRET_QUERY.sub(r"\1REDACTED", text)


def validate_result(obj) -> dict:
    """Validate one scoring result against the strict contract."""
    if not isinstance(obj, dict):
        raise ContractError("result is not a JSON object")
    required = {
        "headline", "consensus_summary", "summary_long", "sources_differ",
        "scale", "permanence", "scale_anchor", "permanence_anchor",
        "domains", "arc_match", "arc_synthesis",
    }
    missing = required - set(obj)
    if missing:
        raise ContractError(f"missing keys: {sorted(missing)}")
    if not isinstance(obj["headline"], str) or not obj["headline"].strip():
        raise ContractError("headline must be a non-empty string")
    if not isinstance(obj["consensus_summary"], str) or not obj["consensus_summary"].strip():
        raise ContractError("consensus_summary must be a non-empty string")
    if not isinstance(obj["summary_long"], str) or not obj["summary_long"].strip():
        raise ContractError("summary_long must be a non-empty string")
    # simple_summary (Dec 2, 2026) rides the same scoring pass
    # as the other summaries, at no added cost: the prompt asks
    # for it beside them. It stays optional in the contract so
    # a result written before it existed still validates; when
    # present it must be real text. The web falls back to the
    # consensus summary for any event that lacks it.
    if "simple_summary" in obj and obj["simple_summary"] is not None:
        if not isinstance(obj["simple_summary"], str) or not obj["simple_summary"].strip():
            raise ContractError("simple_summary must be a non-empty string when present")
    differ = obj["sources_differ"]
    if differ is not None:
        # The differ note is a list of typed entries, never a bare string:
        # output in the older untyped shape fails here with a ContractError
        # (a clean provider failure the service can fall back from), it
        # does not crash the run.
        if not isinstance(differ, list) or not 1 <= len(differ) <= 4:
            raise ContractError(
                "sources_differ must be null or a list of 1-4 typed entries"
            )
        for entry in differ:
            if not isinstance(entry, dict) or "type" not in entry or "text" not in entry:
                raise ContractError(
                    "each sources_differ entry needs a type and a text"
                )
            if entry["type"] not in config.DIFFER_TYPES:
                raise ContractError(
                    f"sources_differ type must be one of {config.DIFFER_TYPES}"
                )
            if not isinstance(entry["text"], str) or not entry["text"].strip():
                raise ContractError("sources_differ text must be a non-empty string")
    for axis in ("scale", "permanence"):
        value = obj[axis]
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            raise ContractError(f"{axis} must be a number")
        if not 0.0 <= float(value) <= 10.0:
            raise ContractError(f"{axis} out of range: {value}")
        if abs(float(value) * 2 - round(float(value) * 2)) > 1e-9:
            raise ContractError(f"{axis} must be in half-point steps: {value}")
    for anchor in ("scale_anchor", "permanence_anchor"):
        if not isinstance(obj[anchor], str) or not obj[anchor].strip():
            raise ContractError(f"{anchor} must cite the rubric anchors")
    domains = obj["domains"]
    if (
        not isinstance(domains, list)
        or not 1 <= len(domains) <= 2
        or any(d not in config.DOMAINS for d in domains)
    ):
        raise ContractError(f"domains must be 1-2 of {config.DOMAINS}")
    arc = obj["arc_match"]
    if not isinstance(arc, dict) or "arc_id" not in arc or "confidence" not in arc:
        raise ContractError("arc_match must have arc_id and confidence")
    if arc["arc_id"] is not None and not isinstance(arc["arc_id"], str):
        raise ContractError("arc_match.arc_id must be a string or null")
    if not isinstance(arc["confidence"], (int, float)) or not 0.0 <= float(arc["confidence"]) <= 1.0:
        raise ContractError("arc_match.confidence must be between 0 and 1")
    _validate_arc_synthesis(obj["arc_synthesis"], arc["arc_id"])
    return obj


def _validate_arc_synthesis(synth, arc_id) -> None:
    """The arc judgment that rides on the same call as the arc match.

    It exists exactly when the call names an arc: null with no match, an
    object with one. Malformed shapes raise ContractError, a clean
    provider failure the service can fall back from.
    """
    if arc_id is None:
        if synth is not None:
            raise ContractError(
                "arc_synthesis must be null when arc_match.arc_id is null"
            )
        return
    if not isinstance(synth, dict):
        raise ContractError(
            "arc_synthesis must be an object when arc_match names an arc"
        )
    unknown = synth.get("still_unknown")
    if (
        not isinstance(unknown, list)
        or len(unknown) > 6
        or any(not isinstance(q, str) or not q.strip() for q in unknown)
    ):
        raise ContractError(
            "arc_synthesis.still_unknown must be a list of at most 6 "
            "non-empty strings"
        )
    if not isinstance(synth.get("what_would_resolve"), str) or not synth[
        "what_would_resolve"
    ].strip():
        raise ContractError(
            "arc_synthesis.what_would_resolve must be a non-empty string"
        )
    if not isinstance(synth.get("resolved"), bool):
        raise ContractError("arc_synthesis.resolved must be a boolean")
    note = synth.get("resolution_note")
    if synth["resolved"]:
        if not isinstance(note, str) or not note.strip():
            raise ContractError(
                "arc_synthesis.resolution_note is required when resolved "
                "is true"
            )
    elif note is not None:
        raise ContractError(
            "arc_synthesis.resolution_note must be null when resolved "
            "is false"
        )


def _post_json(url: str, body: dict, headers: dict) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", **headers},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            raise RateLimitError(f"HTTP 429 from {redact_secrets(url)}") from exc
        raise ProviderError(f"HTTP {exc.code} from {redact_secrets(url)}") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise ProviderError(f"request failed: {redact_secrets(str(exc))}") from exc


class GeminiProvider:
    """Google AI Studio, Gemini Flash-Lite free tier (primary)."""

    name = "gemini"

    def __init__(self, api_key: str, model: str = config.GEMINI_MODEL):
        self.api_key = api_key
        self.model = model

    def _generate_json(self, prompt: str):
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:generateContent?key={self.api_key}"
        )
        data = _post_json(
            url,
            {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    # Temperature 0 (2026-12-01): scoring is a judgment
                    # the reader's filter depends on; sampling variance
                    # between identical calls is pure noise in that
                    # judgment, and the batch fidelity A/B is only
                    # meaningful against a deterministic single call.
                    "temperature": config.GEMINI_TEMPERATURE,
                },
            },
            {},
        )
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(text)
        except (KeyError, IndexError, json.JSONDecodeError) as exc:
            raise ContractError(f"gemini response unusable: {exc}") from exc

    def probe(self) -> bool:
        """One tiny request: can this project reach this model at all?

        Rate limits are per model, so a second model is a second
        budget — but only if the project may call it (older models are
        restricted to pre-existing users). run_live probes each
        overflow candidate once per run and keeps the ones that
        answer, instead of burning the overflow budget rediscovering
        a dead model on every event.
        """
        try:
            self._generate_json("Return only this exact JSON object: {}")
            return True
        except Exception:
            return False

    def score_and_synthesize(self, payload: dict) -> dict:
        from .score import build_scoring_prompt

        prompt = build_scoring_prompt(
            payload["cluster"], payload.get("extracted_text"), payload.get("open_arcs", [])
        )
        return validate_result(self._generate_json(prompt))

    def rerank(self, batch: list[dict]):
        """One listwise call over the crowded middle band (see rerank.py)."""
        from .rerank import build_rerank_prompt

        return self._generate_json(build_rerank_prompt(batch))

    def probe_batch_api(self, wait_seconds: float = 150.0) -> str:
        """Probe the asynchronous Batch API with one tiny request.

        The Batch API is a different product from prompt batching:
        every request in a batch job is still its own context, so it
        would multiply volume with no cross event anchoring — if the
        free tier allows it at all, which is exactly what this probe
        settles. Returns a short status string for the run report;
        never raises and never touches production scoring.
        """
        import time as _time

        base = "https://generativelanguage.googleapis.com/v1beta"
        try:
            created = _post_json(
                f"{base}/models/{self.model}:batchGenerateContent?key={self.api_key}",
                {
                    "batch": {
                        "display_name": "essentialist-probe",
                        "input_config": {
                            "requests": {
                                "requests": [
                                    {
                                        "request": {
                                            "contents": [
                                                {"parts": [{"text": "Return only this exact JSON object: {}"}]}
                                            ],
                                            "generationConfig": {
                                                "responseMimeType": "application/json"
                                            },
                                        },
                                        "metadata": {"key": "probe"},
                                    }
                                ]
                            }
                        },
                    }
                },
                {},
            )
            name = created.get("name") or (created.get("batch") or {}).get("name")
            if not name:
                return f"unexpected create response: {str(created)[:120]}"
            deadline = _time.monotonic() + wait_seconds
            state = "unknown"
            while True:
                req = urllib.request.Request(
                    f"{base}/{name}?key={self.api_key}", method="GET"
                )
                with urllib.request.urlopen(req, timeout=60) as resp:
                    job = json.loads(resp.read().decode("utf-8"))
                state = (job.get("state") or (job.get("batch") or {}).get("state")
                         or "unknown")
                if state not in ("JOB_STATE_PENDING", "JOB_STATE_RUNNING",
                                 "JOB_STATE_QUEUED", "unknown"):
                    return f"batch job reached {state}"
                if _time.monotonic() >= deadline:
                    return f"batch job accepted, still {state} after {int(wait_seconds)}s"
                _time.sleep(20.0)
        except Exception as exc:  # the probe must never fail a run
            return (
                f"batch api error: {type(exc).__name__}: "
                f"{redact_secrets(str(exc))[:160]}"
            )

    def score_batch(self, payloads: list[dict]) -> list[dict | None]:
        """Score several payloads in one request (owner's scale plan).

        The batch prompt carries the identical rubric and per event
        contract as the single call; each returned object is validated
        on its own, and an entry that is missing or malformed comes
        back None so the service can retry that one event singly
        instead of losing the whole batch to one bad object.
        """
        from .score import build_batch_scoring_prompt

        parsed = self._generate_json(build_batch_scoring_prompt(payloads))
        if not isinstance(parsed, dict) or not isinstance(parsed.get("results"), list):
            raise ContractError("gemini batch response has no results array")
        out: list[dict | None] = []
        for idx in range(len(payloads)):
            entry = parsed["results"][idx] if idx < len(parsed["results"]) else None
            if entry is None:
                out.append(None)
                continue
            try:
                out.append(validate_result(entry))
            except ContractError:
                out.append(None)
        return out


class GroqProvider:
    """Groq free tier (fallback 1), OpenAI-compatible chat endpoint."""

    name = "groq"

    def __init__(self, api_key: str, model: str = config.GROQ_MODEL):
        self.api_key = api_key
        self.model = model

    def score_and_synthesize(self, payload: dict) -> dict:
        from .score import build_scoring_prompt

        prompt = build_scoring_prompt(
            payload["cluster"], payload.get("extracted_text"), payload.get("open_arcs", [])
        )
        data = _post_json(
            "https://api.groq.com/openai/v1/chat/completions",
            {
                "model": self.model,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
            },
            {"Authorization": f"Bearer {self.api_key}"},
        )
        try:
            text = data["choices"][0]["message"]["content"]
            return validate_result(json.loads(text))
        except (KeyError, IndexError, json.JSONDecodeError) as exc:
            raise ContractError(f"groq response unusable: {exc}") from exc


def _fake_differences(cluster) -> list[dict] | None:
    """Deterministic typed differences for the FakeProvider.

    Compares one representative item per reporting lineage (wire copies
    have nothing to differ with — they are the same report):
    - fact: the lineages cite different figures, i.e. the numeric tokens
      in their titles and summaries are not the same set.
    - framing: the lineages lead their headlines with different content
      words, i.e. they open on different aspects of the story.
    One lineage, or lineages that agree on both checks, returns None.
    """
    import re

    from .textutil import keywords, tokenize

    reps = [
        sorted(group, key=lambda i: (i.source_tier, i.published_at or i.fetched_at))[0]
        for group in cluster.lineage_groups
    ]
    if len(reps) < 2:
        return None
    entries: list[dict] = []
    figures = [
        set(re.findall(r"\d+(?:\.\d+)?", f"{r.title} {r.summary}")) for r in reps
    ]
    if any(f != figures[0] for f in figures[1:]):
        entries.append(
            {
                "type": "fact",
                "text": "Outlets give different figures for key numbers in this story.",
            }
        )
    leads = []
    for rep in reps:
        title_keywords = keywords(rep.title)
        leads.append(
            next((t for t in tokenize(rep.title) if t in title_keywords), None)
        )
    if len(set(leads)) > 1:
        entries.append(
            {
                "type": "framing",
                "text": "Outlets lead with different aspects of the story.",
            }
        )
    return entries or None


def _fake_arc_judgment(payload: dict, cluster) -> tuple[dict, dict | None]:
    """Deterministic arc match + synthesis for the FakeProvider.

    Suggests the open arc whose title keywords the cluster's text covers
    best (at least half of the title's keywords must appear), and judges
    that arc still open with plainly generic lines. Real providers write
    the real judgments; the fake only keeps the contract honest end to
    end. Returns (arc_match, arc_synthesis).
    """
    from .textutil import keywords

    no_match = ({"arc_id": None, "confidence": 0.0}, None)
    open_arcs = payload.get("open_arcs") or []
    if not open_arcs:
        return no_match
    words = keywords(cluster.text())
    best, best_cover = None, 0.0
    for arc in open_arcs:
        title_words = keywords(arc["title"])
        if not title_words:
            continue
        cover = len(words & title_words) / len(title_words)
        if cover > best_cover:
            best, best_cover = arc, cover
    if best is None or best_cover < 0.5:
        return no_match
    return (
        {"arc_id": best["id"], "confidence": 0.7},
        {
            "still_unknown": [
                "The final outcome of this story is not yet known."
            ],
            "what_would_resolve": (
                "A decisive development that settles the open questions "
                "in this story."
            ),
            "resolved": False,
            "resolution_note": None,
        },
    )


class FakeProvider:
    """Deterministic stand-in implementing the same contract. For tests/demo.

    Scores derive only from the cluster's corroboration and rubric keyword
    signals, so the demo output is stable and the contract tests are real.
    """

    name = "fake"

    def score_and_synthesize(self, payload: dict) -> dict:
        from .extract import first_sentence, opening_sentences, strip_title_prefix
        from .score import deterministic_pre_score, snap_half

        cluster = payload["cluster"]
        pre = deterministic_pre_score(cluster)
        rep = cluster.representative
        text = payload.get("extracted_text") or rep.summary or rep.title
        text = strip_title_prefix(text, rep.title)
        scale = snap_half(pre + 0.5)
        permanence = snap_half(max(0.5, pre - 0.5))
        domains = [payload["feed_domain"]] if payload.get("feed_domain") in config.DOMAINS else [config.DOMAINS[0]]
        arc_match, arc_synthesis = _fake_arc_judgment(payload, cluster)
        return validate_result(
            {
                "headline": rep.title,
                "consensus_summary": first_sentence(text),
                "summary_long": opening_sentences(text),
                "simple_summary": first_sentence(text),
                "sources_differ": _fake_differences(cluster),
                "scale": scale,
                "permanence": permanence,
                "scale_anchor": "fake provider: derived from deterministic pre-score",
                "permanence_anchor": "fake provider: derived from deterministic pre-score",
                "domains": domains,
                "arc_match": arc_match,
                "arc_synthesis": arc_synthesis,
            }
        )

    def rerank(self, batch: list[dict]) -> dict:
        """Deterministic spread: more outlets, a little higher; fewer, lower."""
        rows = []
        for e in batch:
            bump = 1.0 if e.get("outlet_count", 0) >= 10 else (-1.0 if e.get("outlet_count", 0) <= 4 else 0.0)
            rows.append({"id": e["id"], "scale": e["scale"] + bump, "permanence": e["permanence"] + bump / 2})
        return {"results": rows}

    def score_batch(self, payloads: list[dict]) -> list[dict | None]:
        """The fake scores deterministically, so batching changes
        nothing about its answers: the demo exercises the batch path
        end to end with zero drift by construction."""
        return [self.score_and_synthesize(p) for p in payloads]


class PendingQueue:
    """File-backed queue of cluster payloads waiting for LLM capacity."""

    def __init__(self, directory: Path):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)

    def _path(self, cluster_id: str) -> Path:
        return self.directory / f"{cluster_id}.json"

    def enqueue(self, cluster_id: str, payload: dict) -> None:
        record = {
            "cluster_id": cluster_id,
            "titles": [i.title for i in payload["cluster"].items],
            "sources": payload["cluster"].sources,
            "extracted_text": payload.get("extracted_text"),
            "feed_domain": payload.get("feed_domain"),
        }
        self._path(cluster_id).write_text(json.dumps(record, indent=1), encoding="utf-8")

    def pending_ids(self) -> list[str]:
        return sorted(p.stem for p in self.directory.glob("*.json"))

    def remove(self, cluster_id: str) -> None:
        self._path(cluster_id).unlink(missing_ok=True)

    def __len__(self) -> int:
        return len(self.pending_ids())


class ScoringService:
    """Fallback chain + pacing + backoff + per-run budget + pending queue."""

    def __init__(
        self,
        providers: list,
        budget: int = config.LLM_CALLS_PER_RUN_BUDGET,
        queue: PendingQueue | None = None,
        sleeper=time.sleep,
        min_interval: float = config.LLM_MIN_INTERVAL_SECONDS,
        max_retries: int = config.LLM_MAX_RETRIES,
    ):
        self.providers = providers
        self.budget = budget
        self.queue = queue
        self.sleeper = sleeper
        self.min_interval = min_interval
        self.max_retries = max_retries
        self.calls_used = 0
        self._last_call_at: float | None = None
        # Indices of the most recent score_batch call for which at
        # least one provider request was actually made. The extractive
        # fallback wrapper reads it to tell attempted-and-failed (fall
        # back) from never-attempted (stays queued).
        self.last_batch_attempted: set[int] = set()

    def _pace(self) -> None:
        if self._last_call_at is not None and self.min_interval > 0:
            self.sleeper(self.min_interval)
        self._last_call_at = 0.0  # pacing is interval-based; value unused beyond set-ness

    def score(self, payload: dict) -> tuple[dict, str] | None:
        """Score one cluster payload.

        Returns (result, provider_name), or None when the budget is exhausted
        or every provider failed — in which case the payload is queued.
        """
        cluster_id = payload["cluster"].id
        if self.calls_used >= self.budget:
            if self.queue is not None:
                self.queue.enqueue(cluster_id, payload)
            return None
        for provider in self.providers:
            for attempt in range(self.max_retries):
                if self.calls_used >= self.budget:
                    break
                self._pace()
                self.calls_used += 1
                try:
                    return provider.score_and_synthesize(payload), provider.name
                except RateLimitError:
                    if attempt < self.max_retries - 1:
                        self.sleeper(min(60.0, 2.0 * (2**attempt)))
                    continue
                except (ProviderError, ContractError):
                    break  # try the next provider
        if self.queue is not None:
            self.queue.enqueue(cluster_id, payload)
        return None

    def score_batch(self, payloads: list[dict]) -> list[tuple[dict, str] | None]:
        """Score many payloads, batching where a provider supports it.

        The budget counts provider requests, and one batch request
        scores config.BATCH_SIZE events: that is how a run scores 200
        events inside the request budget that used to score 20
        (owner's scale plan, 2026-11-30). Events a batch response
        drops or garbles fall back to the single call path below, and
        events no provider could score are queued by that path,
        exactly as score() queues them.
        """
        results: list[tuple[dict, str] | None] = [None] * len(payloads)
        attempted: set[int] = set()
        remaining = list(range(len(payloads)))
        for provider in self.providers:
            if not remaining:
                break
            batch_fn = getattr(provider, "score_batch", None)
            if batch_fn is None:
                continue
            still: list[int] = []
            for start in range(0, len(remaining), config.BATCH_SIZE):
                idxs = remaining[start : start + config.BATCH_SIZE]
                if self.calls_used >= self.budget:
                    still.extend(idxs)
                    continue
                self._pace()
                self.calls_used += 1
                attempted.update(idxs)
                try:
                    outs = batch_fn([payloads[i] for i in idxs])
                except (RateLimitError, ProviderError, ContractError):
                    still.extend(idxs)
                    continue
                for i, out in zip(idxs, outs):
                    if out is not None:
                        results[i] = (out, provider.name)
                    else:
                        still.append(i)
            remaining = still
        for i in remaining:
            before = self.calls_used
            scored = self.score(payloads[i])
            if self.calls_used > before:
                attempted.add(i)
            if scored is not None:
                results[i] = scored
        self.last_batch_attempted = attempted
        return results
