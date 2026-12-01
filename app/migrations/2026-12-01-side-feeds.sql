-- Side feeds in the digest (2026-12-01, Pro): the reader's choice
-- to carry a Local section and an Ideas section in their email
-- digest, and the region their Local lane reads.
--
-- Written, NOT applied: like the personalization migration, this
-- waits on the owner's word. Until it is applied, the digest page
-- keeps these choices on the device and the sender's
-- prefs_from_row reads them with defaults (off, no region), so
-- nothing changes for any reader. The region is a file stem from
-- the pipeline's region table (e.g. 'tucson-az', 'az'); the sender
-- validates the shape before it ever names a file.

alter table slow_news.user_preferences
  add column if not exists digest_include_local boolean not null default false,
  add column if not exists digest_include_ideas boolean not null default false,
  add column if not exists local_region text not null default '';
