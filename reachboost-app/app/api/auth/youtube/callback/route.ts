import {NextRequest,NextResponse} from "next/server";
import {pool} from "../../../../lib/db";
import {encryptToken} from "../../../../lib/linkedin-crypto";
import {validSession,equal} from "../../../../lib/workspace-session";
export async function GET(request:NextRequest){
 const redirect=process.env.YOUTUBE_REDIRECT_URI;
 if(!redirect)return NextResponse.json({error:"Configuration missing"},{status:503});
 function finish(status:string){const url=new URL("/dashboard",redirect!);url.searchParams.set("youtube",status);const response=NextResponse.redirect(url);response.cookies.set("rb_youtube_state","",{path:"/api/auth/youtube",maxAge:0,httpOnly:true,secure:true,sameSite:"lax"});return response;}
 const code=request.nextUrl.searchParams.get("code"),state=request.nextUrl.searchParams.get("state"),[saved,session]=(request.cookies.get("rb_youtube_state")?.value||"").split(":");
 if(!validSession(session)||!code||!state||!saved||!equal(state,saved))return finish("authorization_failed");
 try{
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({code,client_id:process.env.YOUTUBE_CLIENT_ID!,client_secret:process.env.YOUTUBE_CLIENT_SECRET!,redirect_uri:redirect,grant_type:"authorization_code"}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)return finish("token_failed");const token=await r.json();
 if(typeof token.refresh_token!=="string"||typeof token.access_token!=="string")return finish("token_failed");
 const c=await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",{headers:{Authorization:"Bearer "+token.access_token},signal:AbortSignal.timeout(15000)});
 if(!c.ok)return finish("channel_failed");const channels=(await c.json()).items;
 if(!Array.isArray(channels)||channels.length!==1||!channels[0].id)return finish("channel_selection_required");
 await pool.query("INSERT INTO youtube_accounts(channel_id,channel_title,encrypted_refresh_token) VALUES($1,$2,$3) ON CONFLICT(channel_id) DO UPDATE SET channel_title=EXCLUDED.channel_title,encrypted_refresh_token=EXCLUDED.encrypted_refresh_token,connected_at=NOW()",[channels[0].id,channels[0].snippet.title,encryptToken(token.refresh_token)]);
 // Collect the new analytics on the next worker run instead of waiting for the hourly check.
 await pool.query("UPDATE boost_jobs j SET next_run=NOW() FROM campaigns c WHERE c.id=j.campaign_id AND c.platform='YouTube' AND j.state<>'paused'").catch(()=>{});
 return finish("connected");
 }catch{return finish("connection_failed");}
}
