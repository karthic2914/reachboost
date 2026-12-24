import {NextResponse} from "next/server";
import {equal} from "../../../../lib/workspace-session";
import {pool} from "../../../../lib/db";
import {ownerToken,readOwnedVideo,updateOwnedVideo} from "../../../../lib/youtube-owner";
export async function POST(request:Request){
 const secret=process.env.REACHBOOST_ADMIN_TOKEN;
 if(!secret||!equal(request.headers.get("authorization")||"","Bearer "+secret))return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
 const action=(await pool.query(`WITH next AS (SELECT id FROM youtube_metadata_actions WHERE status='approved' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE youtube_metadata_actions a SET status='processing' FROM next WHERE a.id=next.id RETURNING a.*`)).rows[0];
 if(!action)return NextResponse.json({status:"idle"});
 let attempted=false;
 try{
 const token=await ownerToken(action.channel_id);
 const current=await readOwnedVideo(action.video_id,action.channel_id,token);
 const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
 const original=action.original_snippet;
 if(!Object.keys(current).every(k=>same(current[k as keyof typeof current],original[k]))||Object.keys(current).length!==Object.keys(original).length){
 await pool.query("UPDATE youtube_metadata_actions SET status='stale' WHERE id=$1",[action.id]);return NextResponse.json({status:"stale",actionId:action.id});
 }
 attempted=true;
 await updateOwnedVideo(action.video_id,token,action.proposed_snippet);
 await pool.query("UPDATE youtube_metadata_actions SET status='applied',applied_at=NOW() WHERE id=$1",[action.id]);
 return NextResponse.json({status:"applied",actionId:action.id});
 }catch{
 await pool.query("UPDATE youtube_metadata_actions SET status=$2 WHERE id=$1 AND status='processing'",[action.id,attempted?"uncertain":"cancelled"]);
 return NextResponse.json({status:attempted?"uncertain":"cancelled",actionId:action.id},{status:502});
 }
 }catch{return NextResponse.json({error:"Execution unavailable"},{status:503});}
}
