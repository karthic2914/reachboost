import {NextRequest,NextResponse} from "next/server";
import {cookieName,validSession} from "../../../lib/workspace-session";
import {ownerToken,readOwnedVideo} from "../../../lib/youtube-owner";
import {pool} from "../../../lib/db";
export async function GET(request:NextRequest){
 if(!validSession(request.cookies.get(cookieName)?.value))return NextResponse.json({error:"Unauthorized"},{status:401});
 const video=request.nextUrl.searchParams.get("videoId")||"",channel=request.nextUrl.searchParams.get("channelId")||"";
 if(!/^[A-Za-z0-9_-]{11}$/.test(video)||!/^UC[A-Za-z0-9_-]{22}$/.test(channel))return NextResponse.json({error:"Invalid identifiers"},{status:400});
 try{
 const token=await ownerToken(channel);await readOwnedVideo(video,channel,token);
 const end=new Date(Date.now()-3*86400000),start=new Date(end.getTime()-27*86400000);
 const dates={startDate:start.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)};
 async function report(dimensions:string,metrics:string){
 const q=new URLSearchParams({ids:"channel==MINE",...dates,filters:"video=="+video,dimensions,metrics});
 const r=await fetch("https://youtubeanalytics.googleapis.com/v2/reports?"+q,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(15000),cache:"no-store"});
 if(!r.ok)return {status:"unavailable",httpStatus:r.status,rows:null};
 const data=await r.json();return {status:"reported",columns:data.columnHeaders||[],rows:data.rows||[]};
 }
 const [traffic,watch,retention]=await Promise.all([report("insightTrafficSourceType","views,estimatedMinutesWatched"),report("day","views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage"),report("elapsedVideoTimeRatio","audienceWatchRatio,relativeRetentionPerformance")]);
 const sourceRows=traffic.rows||[];
 const search=sourceRows.find((row:unknown[])=>row[0]==="YT_SEARCH");
 const suggested=sourceRows.find((row:unknown[])=>row[0]==="RELATED_VIDEO");
 const strategy={searchViews:search?.[1]??null,suggestedViews:suggested?.[1]??null,action:traffic.status!=="reported"?"await_authorized_measurement":!search&&!suggested?"insufficient_reported_source_data":Number(search?.[1]??0)<=Number(suggested?.[1]??0)?"review accurate search intent and title alignment":"review related-video audience alignment",requiresExactMetadataApproval:true,automaticEdit:false,causalAttribution:false};
 const result={strategy,videoId:video,channelId:channel,...dates,checkedAt:new Date().toISOString(),traffic,watch,retention,scope:"Owner analytics; delayed and potentially suppressed; not causal attribution"};
 await pool.query("UPDATE content_intelligence ci SET metadata=ci.metadata||$2::jsonb,updated_at=NOW() FROM campaigns c WHERE c.id=ci.campaign_id AND c.platform='YouTube' AND c.post_url=$1",["https://www.youtube.com/watch?v="+video,JSON.stringify({youtubeAnalytics:result})]);
 return NextResponse.json(result);
 }catch{return NextResponse.json({error:"Owner analytics unavailable; verify channel authorization and API access"},{status:503});}
}
