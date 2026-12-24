ALTER TABLE promotion_actions ADD COLUMN IF NOT EXISTS tracking_enabled BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS promotion_referrals (
 id BIGSERIAL PRIMARY KEY,
 action_id BIGINT NOT NULL REFERENCES promotion_actions(id) ON DELETE CASCADE,
 referrer TEXT,
 clicked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_promotion_referrals_action ON promotion_referrals(action_id,clicked_at);
