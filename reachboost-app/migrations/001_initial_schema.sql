-- ReachBoost initial database schema

CREATE TABLE IF NOT EXISTS campaigns (
  id BIGSERIAL PRIMARY KEY,
  platform VARCHAR(20) NOT NULL
    CHECK (platform IN ('LinkedIn', 'Facebook', 'YouTube')),
  post_url TEXT NOT NULL,
  topic TEXT NOT NULL,
  target_audience TEXT,
  status VARCHAR(20) DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public_posts (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT UNIQUE NOT NULL
    REFERENCES campaigns(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  is_published BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS analytics (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT NOT NULL
    REFERENCES campaigns(id) ON DELETE CASCADE,
  views BIGINT DEFAULT 0,
  likes BIGINT DEFAULT 0,
  comments BIGINT DEFAULT 0,
  shares BIGINT DEFAULT 0,
  source VARCHAR(30) DEFAULT 'manual',
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS click_events (
  id BIGSERIAL PRIMARY KEY,
  public_post_id BIGINT NOT NULL
    REFERENCES public_posts(id) ON DELETE CASCADE,
  referrer TEXT,
  clicked_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaign_platform
  ON campaigns(platform);

CREATE INDEX IF NOT EXISTS idx_analytics_campaign
  ON analytics(campaign_id);

CREATE INDEX IF NOT EXISTS idx_click_post
  ON click_events(public_post_id);
