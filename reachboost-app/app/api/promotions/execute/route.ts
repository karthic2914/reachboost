import { NextResponse } from "next/server";
import { authorized } from "../../../lib/api-auth";
import { publishToChannel } from "../../../lib/channel-publishers";
import { pool } from "../../../lib/db";
import { markPublisher } from "../../../lib/publisher-heartbeat";
import { publishLinkedIn } from "../../../lib/linkedin-publisher";
import { NotPublishedError } from "../../../lib/publish-error";
import { trackingBase } from "../../../../scripts/distribution-cycle.mjs";

/** Publishes at most one approved post per call. */
export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  markPublisher();
  try {
    // A crash while posting leaves the outcome unknown, so a person has to check before anything is repeated.
    await pool.query("UPDATE promotion_actions SET status='uncertain',last_error='Publishing was interrupted. Check whether the post is live.' WHERE status='processing' AND COALESCE(attempted_at,created_at)<NOW()-interval '10 minutes'");
    const action = (await pool.query(`
      WITH next_action AS (
        SELECT p.id FROM promotion_actions p
        JOIN campaigns campaign ON campaign.id=p.campaign_id
        LEFT JOIN linkedin_accounts a ON a.id=p.account_id
        LEFT JOIN channel_accounts ca ON ca.id=p.channel_account_id
        WHERE p.status='approved' AND p.approved_at IS NOT NULL AND p.scheduled_at<=NOW()
          AND ((p.channel='LinkedIn' AND a.token_expires_at>NOW()) OR (p.channel IN ('Bluesky','Mastodon') AND ca.disabled_at IS NULL))
          AND (NOT p.acquisition_policy OR EXISTS (SELECT 1 FROM acquisition_policies ap WHERE ap.campaign_id=p.campaign_id AND ap.revoked_at IS NULL AND ap.expires_at>NOW()
            AND ((ap.destinations IS NULL AND ap.account_id=p.account_id) OR ap.destinations @> jsonb_build_array(jsonb_build_object('channel',p.channel,'accountId',COALESCE(p.channel_account_id,p.account_id)::text)))
            AND EXISTS (SELECT 1 FROM jsonb_array_elements(ap.variants) v WHERE v->>'title'=p.title AND v->>'commentary'=p.commentary)))
          AND campaign.growth_state NOT IN ('paused','stopped','completed','goal_achieved')
          AND (campaign.growth_ends_at IS NULL OR campaign.growth_ends_at>NOW())
          AND NOT EXISTS (SELECT 1 FROM promotion_actions recent WHERE recent.id<>p.id AND recent.channel=p.channel AND recent.account_id IS NOT DISTINCT FROM p.account_id AND recent.channel_account_id IS NOT DISTINCT FROM p.channel_account_id AND (recent.status IN ('processing','uncertain') OR (recent.status='published' AND recent.published_at>NOW()-interval '24 hours')))
          AND pg_try_advisory_xact_lock(hashtextextended('promotion-account:'||p.channel||COALESCE(p.channel_account_id,p.account_id)::text,0))
        ORDER BY p.scheduled_at,p.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED
      )
      UPDATE promotion_actions p SET status='processing',attempted_at=NOW() FROM next_action n,campaigns c WHERE p.id=n.id AND c.id=p.campaign_id RETURNING p.*,c.post_url`)).rows[0];
    if (!action) return NextResponse.json({ status: "idle", message: "No approved promotions" });

    try {
      let destination = action.post_url;
      if (action.tracking_enabled) {
        const base = trackingBase();
        if (!base) throw new NotPublishedError("REACHBOOST_PUBLIC_URL is not a permanent public address.");
        destination = new URL("/r/" + action.slug, base).href;
      }
      const published = action.channel === "LinkedIn"
        ? await publishLinkedIn(String(action.account_id), destination, action.title, action.commentary)
        : await publishToChannel(String(action.channel_account_id), String(action.id), destination, action.title, action.commentary);
      await pool.query("UPDATE promotion_actions SET status='published',published_at=NOW(),external_post_id=$2,last_error=NULL WHERE id=$1 AND status='processing'", [action.id, published.postId]);
      return NextResponse.json({ status: "published", actionId: action.id, postId: published.postId });
    } catch (e) {
      const status = e instanceof NotPublishedError ? "failed" : "uncertain";
      const reason = e instanceof NotPublishedError ? e.message : "The platform did not confirm the post. Check whether it is live before trying again.";
      await pool.query("UPDATE promotion_actions SET status=$2,last_error=$3 WHERE id=$1 AND status='processing'", [action.id, status, reason]);
      return NextResponse.json({ status, actionId: action.id, message: reason }, { status: 502 });
    }
  } catch { return NextResponse.json({ error: "Promotion execution unavailable" }, { status: 503 }); }
}
