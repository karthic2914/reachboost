import { NextResponse } from "next/server";
import { pool } from "../../../lib/db";
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^\d{1,18}$/.test(id)) return new Response("Invalid post",{status:400});
  try {
    const result = await pool.query(`SELECT c.post_url,c.platform FROM public_posts p JOIN campaigns c ON c.id=p.campaign_id WHERE p.id=$1 AND p.is_published=true`,[id]);
    if (!result.rows.length) return new Response("Not found",{status:404});
    const u = new URL(result.rows[0].post_url);
    const domains = ["linkedin.com","facebook.com","fb.watch","youtube.com","youtu.be"];
    if (u.protocol!=="https:" || u.username || u.password || u.port || !domains.some(d=>u.hostname===d || u.hostname.endsWith("."+d))) return new Response("Invalid destination",{status:400});
    await pool.query("INSERT INTO click_events(public_post_id) VALUES($1)",[id]);
    return NextResponse.redirect(u,302);
  } catch { return new Response("Unavailable",{status:503}); }
}
