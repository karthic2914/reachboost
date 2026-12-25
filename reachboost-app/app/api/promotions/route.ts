import { NextResponse } from "next/server";
import { pool } from "../../lib/db";
import { authorized, isId } from "../../lib/api-auth";
import { publicHttps } from "../../lib/content-url";
import { trackingBase } from "../../../scripts/distribution-cycle.mjs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Creates a tracked link for a community where the owner posts by hand. Nothing is published. */
export async function POST(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const body = await request.json().catch(() => null);
  const place = typeof body?.place === "string" ? body.place.trim().replace(/\s+/g, " ") : "";
  const placeUrl = body?.placeUrl ? publicHttps(String(body.placeUrl))?.href : "";
  if (!isId(body?.campaignId) || !place || place.length > 120 || placeUrl === undefined) return fail("Enter a place name, and a full https:// link if you add one.", 400);
  const base = trackingBase();
  if (!base) return fail("Tracked links need a permanent public address. Set REACHBOOST_PUBLIC_URL to your deployed site.", 409);
  try {
    const row = (await pool.query(`INSERT INTO promotion_actions(campaign_id,channel,place_name,place_url,title,commentary,status,tracking_enabled)
      SELECT c.id,'Community',$2,$3,left(c.topic,200),'','pending',true FROM campaigns c WHERE c.id=$1
      AND NOT EXISTS(SELECT 1 FROM promotion_actions p WHERE p.campaign_id=c.id AND p.channel='Community' AND lower(p.place_name)=lower($2) AND (p.status='pending' OR (p.status='published' AND p.published_at>NOW()-interval '7 days')))
      RETURNING id,slug`, [body.campaignId, place, placeUrl || null])).rows[0];
    return row ? NextResponse.json({ id: String(row.id), link: new URL("/r/" + row.slug, base).href }, { status: 201 }) : fail("This place already has a link from the last 7 days. Posting again so soon can look like spam.", 409);
  } catch { return fail("The link could not be created. Run the database migration.", 503); }
}

const changes: Record<string, string> = {
  // Clicks can arrive before the owner confirms, so the 48-hour window starts at the first one.
  shared: `UPDATE promotion_actions p SET status='published',published_at=LEAST(NOW(),COALESCE((SELECT min(clicked_at) FROM promotion_referrals r WHERE r.action_id=p.id),NOW())) WHERE id=$1 AND channel='Community' AND status='pending'`,
  cancel: `UPDATE promotion_actions SET status='cancelled' WHERE id=$1 AND status IN ('pending','approved')`,
  retry: `UPDATE promotion_actions SET status='approved',last_error=NULL,scheduled_at=NOW() WHERE id=$1 AND status='failed' AND channel<>'Community'`,
  dismiss: `UPDATE promotion_actions SET status='cancelled' WHERE id=$1 AND status='failed'`,
  confirm: `UPDATE promotion_actions SET status='published',published_at=COALESCE(attempted_at,NOW()),last_error=NULL WHERE id=$1 AND status='uncertain'`,
  not_published: `UPDATE promotion_actions SET status='failed',last_error='You confirmed it was not posted.' WHERE id=$1 AND status='uncertain'`,
};
export async function PATCH(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const body = await request.json().catch(() => null);
  if (!isId(body?.id) || typeof body?.action !== "string" || !Object.hasOwn(changes, body.action)) return fail("Unknown change.", 400);
  try {
    const result = await pool.query(changes[body.action], [body.id]);
    return result.rowCount ? NextResponse.json({ updated: true }) : fail("This promotion has already changed. Refresh to see its status.", 409);
  } catch { return fail("The promotion could not be updated.", 503); }
}
