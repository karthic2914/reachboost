-- A title test: the owner approves exact versions, each runs for a fixed time, and the original returns unless one clearly wins.
CREATE TABLE IF NOT EXISTS youtube_metadata_plans (
 campaign_id BIGINT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
 video_id TEXT NOT NULL,
 channel_id TEXT NOT NULL REFERENCES youtube_accounts(channel_id),
 original_snippet JSONB NOT NULL,
 variants JSONB NOT NULL CHECK(jsonb_typeof(variants)='array'),
 days INTEGER NOT NULL CHECK(days BETWEEN 7 AND 28),
 status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','finished','stopped','needs_review')),
 result JSONB,
 approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE youtube_metadata_actions ADD COLUMN IF NOT EXISTS campaign_id BIGINT REFERENCES campaigns(id) ON DELETE SET NULL;
ALTER TABLE youtube_metadata_actions ADD COLUMN IF NOT EXISTS plan_step INTEGER;
ALTER TABLE youtube_metadata_actions ADD COLUMN IF NOT EXISTS applied_snippet JSONB;
ALTER TABLE youtube_metadata_actions ADD COLUMN IF NOT EXISTS attempted_at TIMESTAMPTZ;
ALTER TABLE youtube_metadata_actions ADD COLUMN IF NOT EXISTS last_error TEXT;
