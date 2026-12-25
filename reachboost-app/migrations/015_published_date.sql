-- When the content itself went public, so the newest video is listed first.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
-- Check followed channels again now to fill in the dates.
UPDATE youtube_accounts SET followed_at=NULL WHERE follow;
