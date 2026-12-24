CREATE TABLE IF NOT EXISTS linkedin_accounts (
    id BIGSERIAL PRIMARY KEY,
    linkedin_sub TEXT NOT NULL UNIQUE,
    display_name TEXT,
    encrypted_access_token TEXT NOT NULL,
    token_expires_at TIMESTAMPTZ NOT NULL,
    scopes TEXT,
    connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
