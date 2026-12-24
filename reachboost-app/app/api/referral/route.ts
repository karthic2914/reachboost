import { NextResponse } from "next/server";
import { pool } from "../../lib/db";
export async function GET(request:Request) {
 const id=new URL(request.url).searchParams.get("id")||"";
 if(!/^\d{1,18}$/.test(id))return new Response("Invalid link",{status:400});
 try {
 const result=await pool.query("SELECT c.post_url FROM promotion_actions p JOIN campaigns c ON c.id=p.campaign_id WHERE p.id=$1 AND p.tracking_enabled=true AND p.status IN ('processing','published','uncertain')",[id]);
 if(!result.rows.length)return new Response("Not found",{status:404});
 const u=new URL(result.rows[0].post_url);
 if(u.protocol!=="https:"||u.username||u.password||u.port||!["youtube.com","youtu.be","linkedin.com","facebook.com","fb.watch"].some(d=>u.hostname===d||u.hostname.endsWith("."+d)))return new Response("Invalid destination",{status:400});
 const agent=request.headers.get("user-agent")||"";
 const preview=/bot|crawler|spider|preview|facebookexternalhit|linkedinbot/i.test(agent)||/prefetch|preview/i.test(request.headers.get("purpose")||request.headers.get("sec-purpose")||"");
 let referrer=null;
 try {referrer=new URL(request.headers.get("referer")||"").hostname.slice(0,253);}catch{}
 if(!preview&&agent)await pool.query("INSERT INTO promotion_referrals(action_id,referrer) VALUES($1,$2)",[id,referrer]).catch(()=>{});
 const response=NextResponse.redirect(u,302);response.headers.set("Cache-Control","no-store");return response;
 }catch{return new Response("Unavailable",{status:503});}
}
