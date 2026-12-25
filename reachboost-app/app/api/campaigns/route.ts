import { NextResponse } from "next/server";
import { pool } from "../../lib/db";
import { authorized } from "../../lib/api-auth";
import { contentUrl } from "../../lib/content-url";

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({error:"Authorization required"},{status:401});
  try {
    const result = await pool.query(
       `SELECT c.*, j.state AS job_state, j.last_error AS job_error,
       ci.analysis_status, ci.opportunities AS discovered_opportunities,
       (SELECT COALESCE(json_agg(pa.status),'[]'::json) FROM promotion_actions pa WHERE pa.campaign_id=c.id) AS promotion_states,
       (SELECT count(*)::int FROM promotion_referrals r JOIN promotion_actions pa ON pa.id=r.action_id WHERE pa.campaign_id=c.id) AS tracked_clicks,
       first_read.reading AS baseline_reading, last_read.reading AS latest_reading,
       (SELECT jsonb_build_object('startedAt',p.approved_at,'baselineViews',(SELECT a.views FROM analytics a WHERE a.campaign_id=c.id AND a.source='youtube' AND a.views IS NOT NULL AND a.recorded_at<=p.approved_at ORDER BY a.recorded_at DESC,a.id DESC LIMIT 1),'history',(SELECT COALESCE(jsonb_agg(h ORDER BY h."checkedAt"),'[]'::jsonb) FROM (SELECT a.recorded_at AS "checkedAt",a.views FROM analytics a WHERE a.campaign_id=c.id AND a.source='youtube' AND a.views IS NOT NULL AND a.recorded_at>=p.approved_at ORDER BY a.recorded_at DESC LIMIT 48) h)) FROM acquisition_policies p WHERE p.campaign_id=c.id) AS view_growth
      FROM campaigns c
      LEFT JOIN boost_jobs j ON j.campaign_id=c.id
      LEFT JOIN content_intelligence ci ON ci.campaign_id=c.id
      LEFT JOIN LATERAL (SELECT jsonb_build_object('views',a.views,'likes',a.likes,'comments',a.comments,'subscribers',a.subscribers,'checkedAt',a.recorded_at,'source',a.source) AS reading FROM analytics a WHERE a.campaign_id=c.id AND a.source='youtube' AND c.platform='YouTube' ORDER BY a.recorded_at ASC,a.id ASC LIMIT 1) first_read ON true
      LEFT JOIN LATERAL (SELECT jsonb_build_object('views',a.views,'likes',a.likes,'comments',a.comments,'subscribers',a.subscribers,'checkedAt',a.recorded_at,'source',a.source) AS reading FROM analytics a WHERE a.campaign_id=c.id AND a.source='youtube' AND c.platform='YouTube' ORDER BY a.recorded_at DESC,a.id DESC LIMIT 1) last_read ON true
      ORDER BY COALESCE(c.published_at,c.created_at) DESC,c.id DESC`
    );

    return NextResponse.json(result.rows);
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve campaigns" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({error:"Authorization required"},{status:401});
  try {
    const { platform, post_url, topic, target_audience } =
      await request.json();

    if (
      typeof platform !== "string" ||
      typeof post_url !== "string" ||
      typeof topic !== "string" ||
      !topic.trim() ||
      topic.length > 300 ||
      post_url.length > 2048 ||
      (target_audience != null &&
        (typeof target_audience !== "string" ||
          target_audience.length > 500))
    ) {
      return NextResponse.json(
        { error: "Invalid campaign details" },
        { status: 400 }
      );
    }

    let url = contentUrl(platform, post_url);
    if (!url) return NextResponse.json({ error: "Invalid platform URL" }, { status: 400 });

    url.hash = "";
    const youtubeId = (value: URL) => {
      const parts = value.pathname.split("/");
      return value.hostname === "youtu.be" ? parts[1] : value.pathname === "/watch" ? value.searchParams.get("v") : ["shorts","live","embed"].includes(parts[1]) ? parts[2] : null;
    };
    const id = platform === "YouTube" ? youtubeId(url) : null;
    if (platform === "YouTube") {
      if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return NextResponse.json({error:"Invalid YouTube video URL"},{status:400});
      url = new URL("https://www.youtube.com/watch?v=" + id);
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[url.href]);
      const existing = await client.query("SELECT * FROM campaigns WHERE platform=$1 AND post_url=$2 ORDER BY id LIMIT 1",[platform,url.href]);
      const legacy = id && !existing.rows[0] ? (await client.query("SELECT * FROM campaigns WHERE platform='YouTube' ORDER BY id")).rows.find(row=>{try{return youtubeId(new URL(row.post_url))===id;}catch{return false;}}) : undefined;
      const duplicate = existing.rows[0] ?? legacy;
      const result = duplicate ?? (await client.query(
        "INSERT INTO campaigns(platform,post_url,topic,target_audience) VALUES($1,$2,$3,$4) RETURNING *",
        [platform,url.href,topic.trim(),target_audience || null]
      )).rows[0];
      await client.query("COMMIT");
      return NextResponse.json({...result,already_exists:!!duplicate},{status:duplicate ? 200 : 201});
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  } catch {
    return NextResponse.json(
      { error: "Unable to save campaign" },
      { status: 500 }
    );
  }
}