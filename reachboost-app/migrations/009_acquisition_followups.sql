ALTER TABLE promotion_actions DROP CONSTRAINT IF EXISTS promotion_actions_campaign_id_channel_account_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_promotion_distinct_message ON promotion_actions(campaign_id,channel,account_id,md5(commentary));
CREATE UNIQUE INDEX IF NOT EXISTS idx_promotion_one_inflight ON promotion_actions(campaign_id,channel,account_id) WHERE status IN ('approved','processing','uncertain');
