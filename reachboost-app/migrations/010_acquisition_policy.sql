CREATE TABLE IF NOT EXISTS acquisition_policies (
 campaign_id BIGINT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
 account_id BIGINT NOT NULL REFERENCES linkedin_accounts(id),
 variants JSONB NOT NULL CHECK(jsonb_typeof(variants)='array'),
 approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL,
 revoked_at TIMESTAMPTZ
);
