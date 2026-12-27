import { NextResponse } from "next/server";
import { pool } from "../../lib/db";
import { authorized, isId } from "../../lib/api-auth";
import { publisherSeen } from "../../lib/publisher-heartbeat";
import { publicHttps } from "../../lib/content-url";
import { fits } from "../../../scripts/acquisition-effectiveness.mjs";
import { loadDistribution, trackingBase } from "../../../scripts/distribution-cycle.mjs";
import { rankResearch, strategy } from "../../../scripts/audience-strategy.mjs";
import { promotionVariants } from "../../../scripts/promotion-generator.mjs";

type Variant = { title: string; commentary: string };
type Destination = { channel: string; accountId: string };
type AccountRow = { channel: string; id: string; label: string | null };
type PromotionRow = { id: string; channel: string; place_name: string; place_url: string | null; account_id: string | null; channel_account_id: string | null; slug: string; status: string; last_error: string | null; commentary: string; published_at: string | null; external_post_id: string | null; clicks: string; tracking_enabled: boolean };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const id = new URL(request.url).searchParams.get("campaignId");
  if (!isId(id)) return fail("Unknown campaign.", 400);
  try {
    const loaded = await loadDistribution(pool, id);
    if (!loaded) return fail("Campaign not found.", 404);
    const info = (await pool.query("SELECT c.topic,c.platform,c.content_title,ci.opportunities AS research,ci.audience->'discovery'->>'status' AS discovery,ci.audience->'discovery' AS discovery_details,ci.metadata->'growthPerformance' AS performance,(SELECT ci.metadata->'acquisition'->'opportunities' FROM content_intelligence ci WHERE ci.campaign_id=c.id) AS opportunities,(SELECT row_to_json(g) FROM campaign_goals g WHERE g.campaign_id=c.id AND g.metric='clicks') AS click_goal FROM campaigns c LEFT JOIN content_intelligence ci ON ci.campaign_id=c.id WHERE c.id=$1", [id])).rows[0];
    const base = trackingBase();
    const labels = new Map(loaded.accounts.map((a: AccountRow) => [a.channel + ":" + a.id, a.label]));
    const policy = loaded.policy;
    const subject = info.content_title || info.topic || "";
    const audience = info.platform === "YouTube" && subject ? strategy(subject, loaded.promotions) : null;
    const matches = audience ? rankResearch(subject, info.discovery === "unavailable" ? [] : info.research) : info.opportunities;

    return NextResponse.json({
      audience: audience && { ...audience, discovery: info.discovery, selected: loaded.distribution.selected?.channel ?? null },
      performance: info.performance ?? null,
      discoveryDetails: info.discovery_details ?? null,
      trackingReady: !!base,
      publishing: Date.now() - publisherSeen() < 3 * 60000,
      state: loaded.distribution.state,
      plan: policy && !policy.revoked_at && new Date(policy.expires_at) > new Date() ? { expiresAt: policy.expires_at, variants: policy.variants } : null,
      growthState: loaded.campaign.growth_state,
      clickGoal: info.click_goal,
      destinations: loaded.distribution.candidates.filter(c => c.active || c.experiments).map(c => ({ historyRate:c.historyRate, key: c.key, channel: c.channel, accountId: c.accountId, label: labels.get(c.key) || c.channel, active: c.active, approved: c.approved, verdict: c.verdict, reason: c.reason })),
      sources: loaded.effectiveness.sources,
      promotions: loaded.promotions.map((p: PromotionRow) => ({ id: String(p.id), channel: p.channel, key: p.channel === "Community" ? "Community:" + p.place_name.toLowerCase() : p.channel + ":" + (p.channel_account_id ?? p.account_id), label: p.place_name || labels.get(p.channel + ":" + (p.channel_account_id ?? p.account_id)) || p.channel, placeUrl: p.place_url, link: base && p.tracking_enabled ? new URL("/r/" + p.slug, base).href : null, status: p.status, error: p.last_error, message: p.commentary, publishedAt: p.published_at, postId: p.external_post_id, clicks: Number(p.clicks), tracked: p.tracking_enabled })),
      // Ranked by the background worker on shared topic words and intent.
      suggestions: ((matches ?? []) as { title: string; url: string; platform: string; intent: string; score?: number; matched: string[] }[]).filter(o => publicHttps(o.url) && !loaded.promotions.some((p: PromotionRow) => p.place_url === o.url && p.status !== "cancelled")).slice(0, 5).map(o => ({ title: o.title, url: o.url, platform: o.platform, intent: o.intent, score: audience ? o.score : undefined, matched: o.matched })),
      drafts: audience ? audience.drafts : promotionVariants({ title: info.content_title, topic: info.topic, platform: info.platform }).map(v => v.commentary),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch { return fail("Results are unavailable. Run the database migration.", 503); }
}

/** Approves exact messages for exact accounts, for a limited time. */
export async function POST(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const body = await request.json().catch(() => null);
  const { campaignId, accountId, variants, approved, days } = body ?? {};
  const destinations: Destination[] = Array.isArray(body?.destinations) ? body.destinations : [{ channel: "LinkedIn", accountId }];
  const messages: Variant[] = Array.isArray(variants) ? variants : [];
  if (approved !== true || !isId(campaignId) || !Number.isInteger(days) || days < 1 || days > 7
    || messages.length < 1 || messages.length > 3 || messages.some(v => typeof v?.title !== "string" || !v.title.trim() || v.title.length > 200 || typeof v.commentary !== "string" || !v.commentary.trim() || v.commentary.length > 3000)
    || new Set(messages.map(v => v.commentary.trim())).size !== messages.length) return fail("Approve one to three different messages, for 1 to 7 days.", 400);
  if (destinations.length < 1 || destinations.length > 6 || destinations.some(d => !["LinkedIn", "Bluesky", "Mastodon"].includes(d?.channel) || !isId(d.accountId)) || new Set(destinations.map(d => d.channel + d.accountId)).size !== destinations.length) return fail("Choose at least one connected account.", 400);
  const tooLong = destinations.find(d => !messages.some(v => fits(d.channel, v.commentary.trim())));
  if (tooLong) return fail(`None of these messages is short enough for ${tooLong.channel}. Bluesky allows 300 characters and Mastodon 470.`, 400);
  if (!trackingBase()) return fail("Automatic posting needs a permanent public address for tracked links. Set REACHBOOST_PUBLIC_URL to your deployed site.", 409);
  const client = await pool.connect().catch(() => null);
  if (!client) return fail("The database is unavailable.", 503);
  try {
    await client.query("BEGIN");
    for (const d of destinations) {
      const found = d.channel === "LinkedIn" ? await client.query("SELECT 1 FROM linkedin_accounts WHERE id=$1 AND token_expires_at>NOW()", [d.accountId]) : await client.query("SELECT 1 FROM channel_accounts WHERE id=$1 AND channel=$2 AND disabled_at IS NULL", [d.accountId, d.channel]);
      if (!found.rowCount) { await client.query("ROLLBACK"); return fail(`Reconnect your ${d.channel} account first.`, 409); }
    }
    const saved = await client.query(`INSERT INTO acquisition_policies(campaign_id,account_id,destinations,variants,expires_at)
      SELECT c.id,NULL,$2::jsonb,$3::jsonb,NOW()+$4::int*interval '1 day' FROM campaigns c WHERE c.id=$1 AND c.growth_state NOT IN ('paused','stopped','completed','goal_achieved')
      ON CONFLICT(campaign_id) DO UPDATE SET account_id=NULL,destinations=EXCLUDED.destinations,variants=EXCLUDED.variants,approved_at=NOW(),expires_at=EXCLUDED.expires_at,revoked_at=NULL RETURNING expires_at`,
      [campaignId, JSON.stringify(destinations.map(d => ({ channel: d.channel, accountId: d.accountId }))), JSON.stringify(messages.map(v => ({ title: v.title.trim(), commentary: v.commentary.trim() }))), days]);
    if (!saved.rowCount) { await client.query("ROLLBACK"); return fail("This campaign has ended, so it cannot start a new plan.", 409); }
    // Queued posts that the new plan no longer covers must not go out.
    await client.query(`UPDATE promotion_actions p SET status='cancelled' FROM acquisition_policies a WHERE a.campaign_id=p.campaign_id AND p.campaign_id=$1 AND p.status='approved' AND p.acquisition_policy
      AND NOT (a.destinations @> jsonb_build_array(jsonb_build_object('channel',p.channel,'accountId',COALESCE(p.channel_account_id,p.account_id)::text)) AND a.variants @> jsonb_build_array(jsonb_build_object('commentary',p.commentary)))`, [campaignId]);
    await client.query("INSERT INTO boost_jobs(campaign_id) VALUES($1) ON CONFLICT(campaign_id) DO UPDATE SET state='queued',next_run=NOW(),last_error=NULL,updated_at=NOW()", [campaignId]);
    await client.query("COMMIT");
    return NextResponse.json({ expiresAt: saved.rows[0].expires_at }, { status: 201 });
  } catch { await client.query("ROLLBACK").catch(() => {}); return fail("The plan could not be saved. Run the database migration.", 503); }
  finally { client.release(); }
}

export async function DELETE(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const id = new URL(request.url).searchParams.get("campaignId");
  if (!isId(id)) return fail("Unknown campaign.", 400);
  try {
    await pool.query(`WITH revoked AS (UPDATE acquisition_policies SET revoked_at=NOW() WHERE campaign_id=$1 RETURNING campaign_id) UPDATE promotion_actions SET status='cancelled' WHERE campaign_id IN (SELECT campaign_id FROM revoked) AND status='approved' AND acquisition_policy=true`, [id]);
    return NextResponse.json({ revoked: true });
  } catch { return fail("The plan could not be stopped.", 503); }
}

