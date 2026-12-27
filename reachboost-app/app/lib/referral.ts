import "server-only";
import { NextResponse } from "next/server";
import { pool } from "./db";
import { publicHttps } from "./content-url";

/** Sends a visitor to the original content and counts the click, leaving out link previews and bots. */
export async function followReferral(request: Request, column: "id" | "slug", value: string) {
  try {
    const row = (await pool.query(`SELECT p.id,p.tracking_enabled,c.post_url FROM promotion_actions p JOIN campaigns c ON c.id=p.campaign_id WHERE p.${column}=$1`, [value])).rows[0];
    // A link that is already public keeps working, even after its promotion was cancelled.
    if (!row?.tracking_enabled) return new Response("Not found", { status: 404 });
    const destination = publicHttps(row.post_url);
    if (!destination) return new Response("Invalid destination", { status: 400 });
    const agent = request.headers.get("user-agent") || "";
    const automated = request.method !== "GET" || !agent || /bot|crawl|spider|preview|facebookexternalhit|embed|cardyb|mastodon|curl|wget|python|headless|monitor/i.test(agent) || /prefetch|preview/i.test(request.headers.get("purpose") || request.headers.get("sec-purpose") || "");
    let referrer = null;
    try { referrer = new URL(request.headers.get("referer") || "").hostname.slice(0, 253); } catch { /* Often withheld. */ }
    if (!automated) await pool.query("INSERT INTO promotion_referrals(action_id,referrer) VALUES($1,$2)", [row.id, referrer]).catch(() => { console.error("Referral recording failed"); });
    const response = NextResponse.redirect(destination, 302);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  } catch { return new Response("Unavailable", { status: 503 }); }
}

