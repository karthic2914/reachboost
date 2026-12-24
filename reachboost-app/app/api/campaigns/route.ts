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
      "SELECT * FROM campaigns ORDER BY created_at DESC"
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
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[url.href]);
      const existing = await client.query("SELECT * FROM campaigns WHERE platform=$1 AND post_url=$2 ORDER BY id LIMIT 1",[platform,url.href]);
      const result = existing.rows[0] ?? (await client.query(
        "INSERT INTO campaigns(platform,post_url,topic,target_audience) VALUES($1,$2,$3,$4) RETURNING *",
        [platform,url.href,topic.trim(),target_audience || null]
      )).rows[0];
      await client.query("COMMIT");
      return NextResponse.json(result,{status:existing.rowCount ? 200 : 201});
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