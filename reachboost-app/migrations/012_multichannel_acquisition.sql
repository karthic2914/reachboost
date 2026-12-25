-- Accounts on channels that allow posting to your own profile with an app password or access token.
CREATE TABLE IF NOT EXISTS channel_accounts (
 id BIGSERIAL PRIMARY KEY,
 channel TEXT NOT NULL CHECK(channel IN ('Bluesky','Mastodon')),
 handle TEXT NOT NULL,
 service_url TEXT NOT NULL,
 encrypted_secret TEXT NOT NULL,
 connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 disabled_at TIMESTAMPTZ,
 UNIQUE(channel,service_url,handle)
);

-- One promotion belongs to a LinkedIn account, another channel account, or a place the owner posts in by hand.
ALTER TABLE promotion_actions ALTER COLUMN account_id DROP NOT NULL;
ALTER TABLE promotion_actions ADD COLUMN IF NOT EXISTS channel_account_id BIGINT REFERENCES channel_accounts(id);
ALTER TABLE promotion_actions ADD COLUMN IF NOT EXISTS place_name TEXT;
ALTER TABLE promotion_actions ADD COLUMN IF NOT EXISTS place_url TEXT;
ALTER TABLE promotion_actions ADD COLUMN IF NOT EXISTS attempted_at TIMESTAMPTZ;
ALTER TABLE promotion_actions ADD COLUMN IF NOT EXISTS slug TEXT;
UPDATE promotion_actions SET slug=substr(md5(random()::text||clock_timestamp()::text||id::text),1,12) WHERE slug IS NULL;
ALTER TABLE promotion_actions ALTER COLUMN slug SET DEFAULT substr(md5(random()::text||clock_timestamp()::text),1,12);
ALTER TABLE promotion_actions ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_promotion_slug ON promotion_actions(slug);
ALTER TABLE promotion_actions DROP CONSTRAINT IF EXISTS promotion_actions_destination_check;
ALTER TABLE promotion_actions ADD CONSTRAINT promotion_actions_destination_check CHECK(
 (channel='LinkedIn' AND account_id IS NOT NULL AND channel_account_id IS NULL AND place_name IS NULL) OR
 (channel IN ('Bluesky','Mastodon') AND channel_account_id IS NOT NULL AND account_id IS NULL AND place_name IS NULL) OR
 (channel='Community' AND place_name IS NOT NULL AND account_id IS NULL AND channel_account_id IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS idx_channel_distinct_message ON promotion_actions(campaign_id,channel_account_id,md5(commentary)) WHERE channel_account_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_channel_one_inflight ON promotion_actions(campaign_id,channel_account_id) WHERE channel_account_id IS NOT NULL AND status IN ('approved','processing','uncertain');

-- A plan can approve several destinations. NULL keeps the earlier single LinkedIn account behaviour.
ALTER TABLE acquisition_policies ALTER COLUMN account_id DROP NOT NULL;
ALTER TABLE acquisition_policies ADD COLUMN IF NOT EXISTS destinations JSONB CHECK(destinations IS NULL OR jsonb_typeof(destinations)='array');

-- Clicks on tracked links are measurable for every kind of content.
ALTER TABLE campaign_goals DROP CONSTRAINT IF EXISTS campaign_goals_metric_check;
ALTER TABLE campaign_goals ADD CONSTRAINT campaign_goals_metric_check CHECK(metric IN ('views','likes','comments','subscribers','followers','impressions','shares','clicks'));
