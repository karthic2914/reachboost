import { NextResponse } from "next/server";
import { pool } from "../../lib/db";
import { timingSafeEqual } from "node:crypto";

export async function GET() {
  try {
    const result = await pool.query(`SELECT p.id, p.title, c.platform, c.topic,
      (SELECT count(*) FROM click_events e WHERE e.public_post_id=p.id) AS clicks
      FROM public_posts p JOIN campaigns c ON c.id=p.campaign_id
      WHERE p.is_published=true ORDER BY p.created_at DESC LIMIT 100`);
    return NextResponse.json(result.rows);
  } catch { return NextResponse.json({error:"Discovery unavailable"}, {status:503}); }
}

export async function POST(request: Request) {
  const secret = process.env.REACHBOOST_ADMIN_TOKEN;
  const supplied = request.headers.get("authorization") || "";
  const expected = "Bearer " + secret;
  if (!secret || Buffer.byteLength(supplied) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return NextResponse.json({error:"Admin authorization required"}, {status:401});
  }
  try {
    const {platform, url, topic, consent} = await request.json();
    const domains: Record<string,string[]> = {LinkedIn:["linkedin.com"],Facebook:["facebook.com","fb.watch"],YouTube:["youtube.com","youtu.be"]};
    if (consent !== true || typeof platform !== "string" || !Object.hasOwn(domains,platform) ||
      typeof topic !== "string" || !topic.trim() || topic.length > 300 || typeof url !== "string" || url.length > 2048)
      return NextResponse.json({error:"Invalid details or missing consent"},{status:400});
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port ||
      !domains[platform].some(d=>u.hostname===d || u.hostname.endsWith("."+d)))
      return NextResponse.json({error:"Invalid platform URL"},{status:400});
    const result = await pool.query(`WITH campaign AS (
      INSERT INTO campaigns(platform,post_url,topic) VALUES($1,$2,$3) RETURNING id
      ) INSERT INTO public_posts(campaign_id,title,is_published)
      SELECT id,$3,true FROM campaign RETURNING id`,[platform,u.href,topic.trim()]);
    return NextResponse.json(result.rows[0],{status:201});
  } catch { return NextResponse.json({error:"Publication failed"},{status:500}); }
}
