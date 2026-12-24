CREATE TABLE IF NOT EXISTS promotion_actions (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT NOT NULL
    REFERENCES campaigns(id) ON DELETE CASCADE,
  account_id BIGINT NOT NULL
    REFERENCES linkedin_accounts(id),
  channel TEXT NOT NULL DEFAULT 'LinkedIn',
  title TEXT NOT NULL,
  commentary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'approved',
      'processing',
      'published',
      'failed',
      'uncertain',
      'cancelled'
    )),
  scheduled_at TIMESTAMPTZ DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  external_post_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(campaign_id, channel, account_id)
);

CREATE INDEX IF NOT EXISTS idx_promotion_due
ON promotion_actions(scheduled_at)
WHERE status = 'approved';
