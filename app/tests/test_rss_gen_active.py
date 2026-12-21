"""RSS generation only reads active profiles (C1, 2026-12-21)."""
from pipeline import rss_gen


class SpyRest:
    def __init__(self):
        self.queries = []

    def get(self, table, query="select=*"):
        self.queries.append((table, query))
        return []


def test_rss_gen_asks_only_for_active_profiles(monkeypatch, tmp_path):
    spy = SpyRest()
    monkeypatch.setattr(rss_gen, "service_key", lambda: "k")
    monkeypatch.setattr(rss_gen, "SupabaseREST", lambda key: spy)
    monkeypatch.setattr(rss_gen, "load_published_events", lambda: [])
    monkeypatch.setattr(rss_gen, "RSS_DIR", tmp_path)
    rss_gen.main([])
    profile_queries = [q for t, q in spy.queries if t == "profiles"]
    assert profile_queries and all("is_active=eq.true" in q for q in profile_queries)
