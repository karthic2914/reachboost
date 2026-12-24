CREATE TABLE IF NOT EXISTS youtube_accounts (
 channel_id TEXT PRIMARY KEY,
 channel_title TEXT NOT NULL,
 encrypted_refresh_token TEXT NOT NULL,
 connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS youtube_metadata_actions (
 id BIGSERIAL PRIMARY KEY,
 video_id TEXT NOT NULL,
 channel_id TEXT NOT NULL REFERENCES youtube_accounts(channel_id),
 original_snippet JSONB NOT NULL,
 proposed_snippet JSONB NOT NULL,
 status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','processing','applied','uncertain','stale','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 applied_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS youtube_metadata_one_active ON youtube_metadata_actions(video_id) WHERE status IN ('approved','processing','uncertain');
