-- The owner can let ReachBoost add the channel's public videos by itself.
ALTER TABLE youtube_accounts ADD COLUMN IF NOT EXISTS follow BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE youtube_accounts ADD COLUMN IF NOT EXISTS followed_at TIMESTAMPTZ;
ALTER TABLE youtube_accounts ADD COLUMN IF NOT EXISTS follow_error TEXT;
