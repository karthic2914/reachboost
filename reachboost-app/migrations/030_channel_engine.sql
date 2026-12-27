-- Separate opt-in from following a channel and from any publishing policy.
ALTER TABLE youtube_accounts
  ADD COLUMN engine_on boolean NOT NULL DEFAULT false,
  ADD COLUMN engine_version bigint NOT NULL DEFAULT 0,
  ADD COLUMN engine_due timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN engine_checked timestamptz,
  ADD COLUMN engine_error text,
  ADD COLUMN engine_progress jsonb,
  ADD COLUMN engine_report jsonb NOT NULL DEFAULT '{}';
