import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { pool } from "../../lib/db";

function authorized(request: Request) {
  const token = process.env.REACHBOOST_ADMIN_TOKEN;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + token);
  return !!token && actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({error:"Authorization required"},{status:401});
  try {
    const result = await pool.query(
       `SELECT c.*, j.state AS job_state, j.last_error AS job_error,
       ci.analysis_status, ci.opportunities AS discovered_opportunities,
       (SELECT COALESCE(json_agg(pa.status),'[]'::json) FROM promotion_actions pa WHERE pa.campaign_id=c.id) AS promotion_states,
       first_read.reading AS baseline_reading, last_read.reading AS latest_reading
      FROM campaigns c
      LEFT JOIN boost_jobs j ON j.campaign_id=c.id
      LEFT JOIN content_intelligence ci ON ci.campaign_id=c.id
      LEFT JOIN LATERAL (SELECT jsonb_build_object('views',a.views,'likes',a.likes,'comments',a.comments,'subscribers',a.subscribers,'checkedAt',a.recorded_at,'source',a.source) AS reading FROM analytics a WHERE a.campaign_id=c.id AND a.source='youtube' AND c.platform='YouTube' ORDER BY a.recorded_at ASC,a.id ASC LIMIT 1) first_read ON true
      LEFT JOIN LATERAL (SELECT jsonb_build_object('views',a.views,'likes',a.likes,'comments',a.comments,'subscribers',a.subscribers,'checkedAt',a.recorded_at,'source',a.source) AS reading FROM analytics a WHERE a.campaign_id=c.id AND a.source='youtube' AND c.platform='YouTube' ORDER BY a.recorded_at DESC,a.id DESC LIMIT 1) last_read ON true
      ORDER BY c.created_at DESC`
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

    const domains: Record<string, string[]> = {
      LinkedIn: ["linkedin.com"],
      Facebook: ["facebook.com", "fb.watch"],
      YouTube: ["youtube.com", "youtu.be"]
    };

    if (
      typeof platform !== "string" ||
      !Object.hasOwn(domains, platform) ||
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

    let url: URL;

    try {
      url = new URL(post_url);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL" },
        { status: 400 }
      );
    }

    const validDomain = domains[platform].some(
      domain =>
        url.hostname === domain ||
        url.hostname.endsWith("." + domain)
    );

    if (
      url.protocol !== "https:" ||
      !validDomain ||
      url.username ||
      url.password || url.port
    ) {
      return NextResponse.json(
        { error: "Invalid platform URL" },
        { status: 400 }
      );
    }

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