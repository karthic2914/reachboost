
ALTER TABLE campaigns
DROP CONSTRAINT IF EXISTS campaigns_platform_check;

ALTER TABLE campaigns
ADD CONSTRAINT campaigns_platform_check
CHECK (platform IN (
  'YouTube',
  'LinkedIn',
  'Facebook',
  'Instagram',
  'TikTok',
  'Website',
  'Blog',
  'X',
  'Other'
));

ALTER TABLE campaigns
ADD COLUMN IF NOT EXISTS content_title TEXT,
ADD COLUMN IF NOT EXISTS content_description TEXT,
ADD COLUMN IF NOT EXISTS content_type TEXT,
ADD COLUMN IF NOT EXISTS keywords TEXT[],
ADD COLUMN IF NOT EXISTS growth_objectives JSONB
DEFAULT '["views","likes","comments","subscribers"]'::jsonb,
ADD COLUMN IF NOT EXISTS analyzed_at TIMESTAMPTZ;

ALTER TABLE analytics
ADD COLUMN IF NOT EXISTS subscribers BIGINT,
ADD COLUMN IF NOT EXISTS impressions BIGINT,
ADD COLUMN IF NOT EXISTS followers BIGINT;

CREATE TABLE IF NOT EXISTS content_intelligence (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT NOT NULL UNIQUE
    REFERENCES campaigns(id) ON DELETE CASCADE,
  metadata JSONB DEFAULT '{}'::jsonb,
  audience JSONB DEFAULT '{}'::jsonb,
  opportunities JSONB DEFAULT '[]'::jsonb,
  analysis_status TEXT DEFAULT 'pending',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

