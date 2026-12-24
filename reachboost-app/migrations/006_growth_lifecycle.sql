ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS growth_started_at timestamptz;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS growth_ends_at timestamptz;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS growth_finished_at timestamptz;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS growth_state text NOT NULL DEFAULT 'not_started' CHECK (growth_state IN ('not_started','running','goal_achieved','completed','paused','stopped'));
CREATE TABLE IF NOT EXISTS campaign_goals (
 campaign_id bigint NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
 metric text NOT NULL CHECK(metric IN ('views','likes','comments','subscribers','followers','impressions','shares')),
 target bigint NOT NULL CHECK(target > 0),
 baseline bigint,
 latest bigint,
 source text,
 measured_at timestamptz,
 PRIMARY KEY(campaign_id,metric)
);
CREATE OR REPLACE FUNCTION reachboost_update_goals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source <> 'youtube' THEN RETURN NEW; END IF;
 UPDATE campaign_goals g SET baseline=COALESCE(g.baseline,v.value),latest=v.value,source=NEW.source,measured_at=NEW.recorded_at
 FROM (VALUES ('views',NEW.views),('likes',NEW.likes),('comments',NEW.comments),('subscribers',NEW.subscribers)) v(metric,value)
 JOIN campaigns c ON c.id=NEW.campaign_id
 WHERE g.campaign_id=c.id AND g.metric=v.metric AND v.value IS NOT NULL AND c.platform='YouTube' AND c.growth_state='running' AND NEW.recorded_at>=c.growth_started_at AND (c.growth_ends_at IS NULL OR NEW.recorded_at<=c.growth_ends_at);
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS reachboost_goal_reading ON analytics;
CREATE TRIGGER reachboost_goal_reading AFTER INSERT ON analytics FOR EACH ROW EXECUTE FUNCTION reachboost_update_goals();
