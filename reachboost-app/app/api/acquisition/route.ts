import {NextResponse} from "next/server";
import {timingSafeEqual} from "node:crypto";
import {pool} from "../../lib/db";
function authorized(r:Request){const s=process.env.REACHBOOST_ADMIN_TOKEN;const a=Buffer.from(r.headers.get("authorization")||"");const b=Buffer.from("Bearer "+s);return !!s&&a.length===b.length&&timingSafeEqual(a,b);}
export async function POST(r:Request){
 if(!authorized(r))return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
 const {campaignId,accountId,variants,approved,days}=await r.json();
 if(approved!==true||typeof campaignId!=="string"||!/^\d{1,18}$/.test(campaignId)||typeof accountId!=="string"||!/^\d{1,18}$/.test(accountId)||!Number.isInteger(days)||days<1||days>7||!Array.isArray(variants)||variants.length<1||variants.length>3||variants.some(v=>!v||typeof v.title!=="string"||!v.title.trim()||v.title.length>200||typeof v.commentary!=="string"||!v.commentary.trim()||v.commentary.length>3000)||new Set(variants.map(v=>v.commentary.trim())).size!==variants.length)return NextResponse.json({error:"Explicit approval of one to three distinct messages required"},{status:400});
 const base=new URL(process.env.REACHBOOST_PUBLIC_URL||"");if(base.protocol!=="https:"||base.username||base.password||base.port||base.hostname==="localhost"||base.hostname.endsWith(".app.github.dev"))return NextResponse.json({error:"Stable public HTTPS tracking required"},{status:400});
 const result=await pool.query(`INSERT INTO acquisition_policies(campaign_id,account_id,variants,expires_at)
 SELECT c.id,a.id,$3::jsonb,NOW()+$4::int*interval '1 day' FROM campaigns c CROSS JOIN linkedin_accounts a WHERE c.id=$1 AND a.id=$2 AND a.token_expires_at>NOW() AND c.platform IN ('YouTube','LinkedIn') AND c.growth_state NOT IN ('paused','stopped','completed','goal_achieved')
 ON CONFLICT(campaign_id) DO UPDATE SET account_id=EXCLUDED.account_id,variants=EXCLUDED.variants,approved_at=NOW(),expires_at=EXCLUDED.expires_at,revoked_at=NULL RETURNING campaign_id,expires_at`,[campaignId,accountId,JSON.stringify(variants.map(v=>({title:v.title.trim(),commentary:v.commentary.trim()}))),days]);
 return NextResponse.json(result.rows[0]||{error:"No eligible campaign/account"},{status:result.rowCount?201:409});
 }catch{return NextResponse.json({error:"Acquisition policy unavailable; verify configuration"},{status:503});}
}
export async function DELETE(r:Request){
 if(!authorized(r))return NextResponse.json({error:"Unauthorized"},{status:401});
 const id=new URL(r.url).searchParams.get("campaignId")||"";if(!/^\d{1,18}$/.test(id))return NextResponse.json({error:"Invalid campaign"},{status:400});
 try{await pool.query(`WITH revoked AS (UPDATE acquisition_policies SET revoked_at=NOW() WHERE campaign_id=$1 RETURNING campaign_id) UPDATE promotion_actions SET status='cancelled' WHERE campaign_id IN (SELECT campaign_id FROM revoked) AND status='approved' AND acquisition_policy=true`,[id]);return NextResponse.json({revoked:true});}catch{return NextResponse.json({error:"Revocation unavailable"},{status:503});}
}
