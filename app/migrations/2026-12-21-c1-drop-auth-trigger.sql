-- C1 fix, Phase 4 (PROPOSED, NOT APPLIED). Apply ONLY after Phase 1 is applied,
-- the web client (claim) is live, and the pipeline gate (is_active) is live.
-- Applying it earlier would stop new Essentialist profiles being created for
-- clients that still insert-if-missing without activating them.
--
-- slow_news.handle_new_user() stays in place, unused, for one release as the
-- rollback path; drop it in a later cleanup.

drop trigger if exists slow_news_on_auth_user_created on auth.users;

-- Rollback, verbatim original:
--   create trigger slow_news_on_auth_user_created
--     after insert on auth.users
--     for each row execute function slow_news.handle_new_user();
