-- Color scheme preference (owner direction, 2026-11-30, 10:53 PM
-- MST): picking a color scheme is Pro personalization, and like
-- the theme it persists on the reader's account with the rest of
-- the preferences. One text column on user_preferences carries the
-- scheme id (web/js/config.js COLOR_SCHEMES); null means the
-- default, Dusk. No new table, no new policy: the prefs_owner
-- policy from 2026-11-30-accounts-pro.sql already governs the row.

alter table slow_news.user_preferences
  add column if not exists color_scheme text;
