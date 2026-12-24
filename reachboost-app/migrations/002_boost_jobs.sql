CREATE TABLE IF NOT EXISTS boost_jobs (
 id BIGSERIAL PRIMARY KEY,
 campaign_id BIGINT NOT NULL UNIQUE REFERENCES campaigns(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','monitoring','paused')),
 next_run TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 last_error TEXT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_boost_due ON boost_jobs(next_run) WHERE state <> 'paused';
