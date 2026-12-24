import {NextRequest,NextResponse} from "next/server";
import {cookieName,validSession} from "../../../lib/workspace-session";
import {pool} from "../../../lib/db";
import {ownerToken,readOwnedVideo} from "../../../lib/youtube-owner";
function allowed(r:NextRequest){return validSession(r.cookies.get(cookieName)?.value);}
export async function GET(r:NextRequest){
 if(!allowed(r))return NextResponse.json({error:"Unauthorized"},{status:401});
 try{const accounts=(await pool.query("SELECT channel_id,channel_title,connected_at FROM youtube_accounts")).rows;return NextResponse.json({accounts});}catch{return NextResponse.json({error:"Unavailable"},{status:503});}
}
export async function POST(r:NextRequest){
 if(!allowed(r)||r.headers.get("sec-fetch-site")!=="same-origin")return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
 const {videoId,channelId,title,description,tags,approved,original}=await r.json();
 if(typeof videoId!=="string"||!/^[\w-]{11}$/.test(videoId)||typeof channelId!=="string"||!/^UC[\w-]{22}$/.test(channelId))return NextResponse.json({error:"Invalid video or channel"},{status:400});
 const token=await ownerToken(channelId);const current=await readOwnedVideo(videoId,channelId,token);
 if(approved!==true)return NextResponse.json({current,approvalRequired:true});
 if(!original||JSON.stringify(original)!==JSON.stringify(current))return NextResponse.json({error:"Review current metadata again",current},{status:409});
 if(typeof title!=="string"||!title.trim()||title.length>100||/[<>]/.test(title)||typeof description!=="string"||Buffer.byteLength(description)>5000||/[<>]/.test(description)||!Array.isArray(tags)||tags.some(t=>typeof t!=="string"||!t.trim()||/[<>]/.test(t))||tags.join(",").length>450)return NextResponse.json({error:"Invalid metadata"},{status:400});
 const proposed={...current,title:title.trim(),description,tags};
 const result=await pool.query("INSERT INTO youtube_metadata_actions(video_id,channel_id,original_snippet,proposed_snippet) VALUES($1,$2,$3::jsonb,$4::jsonb) RETURNING id,status",[videoId,channelId,JSON.stringify(current),JSON.stringify(proposed)]);
 return NextResponse.json(result.rows[0],{status:202});
 }catch{return NextResponse.json({error:"Metadata request unavailable or already queued"},{status:503});}
}
