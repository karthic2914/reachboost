import {createDecipheriv} from "node:crypto";
export function strategyFromTraffic(traffic){
 if(traffic?.status!=="reported")return {action:"await_measurement",searchViews:null,suggestedViews:null};
 const read=type=>{const row=traffic.rows?.find(r=>r[0]===type);return row&&Number.isFinite(Number(row[1]))?Number(row[1]):null;};
 const searchViews=read("YT_SEARCH"),suggestedViews=read("RELATED_VIDEO");
 return {searchViews,suggestedViews,action:searchViews===null||suggestedViews===null?"insufficient_source_data":searchViews<suggestedViews?"search_alignment_review":suggestedViews<searchViews?"related_audience_review":"no_preferred_change",requiresExactApproval:true,causalAttribution:false};
}
export async function collectOwnerAnalytics({client,channelId,videoId,fetcher=fetch,env=process.env,now=Date.now()}){
 const checkedAt=new Date(now).toISOString();
 try{
 const account=(await client.query("SELECT encrypted_refresh_token FROM youtube_accounts WHERE channel_id=$1",[channelId])).rows[0];
 if(!account)return {checkedAt,status:"authorization_required"};
 const key=env.LINKEDIN_TOKEN_ENCRYPTION_KEY;
 if(!/^[a-fA-F0-9]{64}$/.test(key||"")||!env.YOUTUBE_CLIENT_ID||!env.YOUTUBE_CLIENT_SECRET)return {checkedAt,status:"configuration_required"};
 const [iv,tag,encrypted]=account.encrypted_refresh_token.split(":");
 const d=createDecipheriv("aes-256-gcm",Buffer.from(key,"hex"),Buffer.from(iv,"hex"));d.setAuthTag(Buffer.from(tag,"hex"));
 const refresh=Buffer.concat([d.update(Buffer.from(encrypted,"hex")),d.final()]).toString("utf8");
 const auth=await fetcher("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:env.YOUTUBE_CLIENT_ID,client_secret:env.YOUTUBE_CLIENT_SECRET,refresh_token:refresh,grant_type:"refresh_token"}),signal:AbortSignal.timeout(15000)});
 if(!auth.ok)return {checkedAt,status:"reauthorization_required"};
 const token=(await auth.json()).access_token;if(!token)return {checkedAt,status:"reauthorization_required"};
 const headers={Authorization:"Bearer "+token};
 const ownership=await fetcher("https://www.googleapis.com/youtube/v3/channels?part=id&mine=true",{headers,signal:AbortSignal.timeout(10000)});
 if(!ownership.ok||!(await ownership.json()).items?.some(x=>x.id===channelId))return {checkedAt,status:"ownership_unverified"};
 const endDate=new Date(now-3*86400000).toISOString().slice(0,10),startDate=new Date(now-30*86400000).toISOString().slice(0,10);
 async function report(dimensions,metrics){try{const q=new URLSearchParams({ids:"channel==MINE",startDate,endDate,filters:"video=="+videoId,dimensions,metrics});const r=await fetcher("https://youtubeanalytics.googleapis.com/v2/reports?"+q,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)return {status:"unavailable",httpStatus:r.status,rows:null};const j=await r.json();return {status:"reported",columns:j.columnHeaders||[],rows:j.rows||[]};}catch{return {status:"unavailable",rows:null};}}
 const [traffic,watch,retention]=await Promise.all([report("insightTrafficSourceType","views,estimatedMinutesWatched"),report("day","views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage"),report("elapsedVideoTimeRatio","audienceWatchRatio,relativeRetentionPerformance")]);
 return {checkedAt,startDate,endDate,status:[traffic,watch,retention].every(r=>r.status==="reported")?"reported":[traffic,watch,retention].some(r=>r.status==="reported")?"partial":"unavailable",traffic,watch,retention,strategy:strategyFromTraffic(traffic)};
 }catch{return {checkedAt,status:"unavailable"};}
}
