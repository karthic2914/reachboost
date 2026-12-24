import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { pool } from "../../lib/db";

function authorized(request: Request) {
  const token = process.env.REACHBOOST_ADMIN_TOKEN;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + token);
  return !!token && actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({error:"Authorization required"}, {status:401});
  try {
    const {url, platform, topic, consent, promotion, audience} = await request.json();
    if (promotion != null && (typeof promotion !== "object" || promotion.approved !== true || typeof promotion.accountId !== "string" || !/^\d{1,18}$/.test(promotion.accountId) || typeof promotion.title !== "string" || !promotion.title.trim() || promotion.title.length > 200 || typeof promotion.commentary !== "string" || !promotion.commentary.trim() || promotion.commentary.length > 3000)) return NextResponse.json({error:"Invalid promotion approval"}, {status:400});
    if (audience != null && (typeof audience !== "string" || audience.length > 500)) return NextResponse.json({error:"Invalid audience"}, {status:400});
    const domains: Record<string,string[]> = {YouTube:["youtube.com","youtu.be"], LinkedIn:["linkedin.com"], Facebook:["facebook.com","fb.watch"]};
    if (consent !== true || typeof platform !== "string" || !Object.hasOwn(domains,platform) || typeof topic !== "string" || !topic.trim() || topic.length > 300 || typeof url !== "string" || url.length > 2048) return NextResponse.json({error:"Invalid campaign or consent"}, {status:400});
    let u: URL;
    try { u = new URL(url); } catch { return NextResponse.json({error:"Invalid URL"}, {status:400}); }
    if (u.protocol !== "https:" || u.username || u.password || u.port || !domains[platform].some(d=>u.hostname===d||u.hostname.endsWith("."+d))) return NextResponse.json({error:"Invalid platform URL"}, {status:400});
    u.hash = "";
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[u.href]);
      const existing = await client.query("SELECT id FROM campaigns WHERE platform=$1 AND post_url=$2 ORDER BY id LIMIT 1",[platform,u.href]);
      const id = existing.rows[0]?.id ?? (await client.query("INSERT INTO campaigns(platform,post_url,topic,target_audience) VALUES($1,$2,$3,$4) RETURNING id",[platform,u.href,topic.trim(),audience || null])).rows[0].id;
      const job = await client.query("INSERT INTO boost_jobs(campaign_id) VALUES($1) ON CONFLICT(campaign_id) DO UPDATE SET state='queued',next_run=NOW(),last_error=NULL,updated_at=NOW() RETURNING id,state",[id]);
      let action = null;
      if (promotion) {
        const account = await client.query("SELECT id FROM linkedin_accounts WHERE id=$1 AND token_expires_at>NOW()", [promotion.accountId]);
        if (!account.rowCount) {
          await client.query("ROLLBACK");
          return NextResponse.json({error:"Active LinkedIn account required"}, {status:400});
        }
        const inserted = await client.query(`INSERT INTO promotion_actions(campaign_id,account_id,title,commentary,status,approved_at)
          VALUES($1,$2,$3,$4,'approved',NOW()) ON CONFLICT(campaign_id,channel,account_id) DO NOTHING RETURNING id,status`,
          [id,promotion.accountId,promotion.title.trim(),promotion.commentary.trim()]);
        action = inserted.rows[0] ?? (await client.query("SELECT id,status FROM promotion_actions WHERE campaign_id=$1 AND account_id=$2 AND channel='LinkedIn'",[id,promotion.accountId])).rows[0];
      }
      await client.query("COMMIT");
      return NextResponse.json({...job.rows[0],campaignId:id,promotion:action},{status:202});
    } catch { await client.query("ROLLBACK"); throw new Error("Queue failed"); } finally { client.release(); }
  } catch { return NextResponse.json({error:"Boost queue unavailable; verify database migration"}, {status:503}); }
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({error:"Authorization required"}, {status:401});
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^\d{1,18}$/.test(id)) return NextResponse.json({error:"Invalid job"}, {status:400});
  try {
    const result = await pool.query(`SELECT j.id,j.campaign_id,j.state,j.last_error,j.updated_at,j.next_run,p.is_published,
      (SELECT COALESCE(json_agg(json_build_object('id',pa.id,'status',pa.status,'external_post_id',pa.external_post_id,'published_at',pa.published_at,'last_error',pa.last_error) ORDER BY pa.id),'[]'::json) FROM promotion_actions pa WHERE pa.campaign_id=j.campaign_id) AS promotions,
      (SELECT count(*) FROM click_events WHERE public_post_id=p.id) AS clicks,
      (SELECT row_to_json(a) FROM analytics a WHERE a.campaign_id=j.campaign_id ORDER BY recorded_at DESC LIMIT 1) AS latest
      FROM boost_jobs j LEFT JOIN public_posts p ON p.campaign_id=j.campaign_id WHERE j.id=$1`,[id]);
    return result.rows.length ? NextResponse.json(result.rows[0]) : NextResponse.json({error:"Job not found"},{status:404});
  } catch { return NextResponse.json({error:"Status unavailable"},{status:503}); }
}
