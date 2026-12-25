import {createDecipheriv} from "node:crypto";
export function strategyFromTraffic(traffic){
 if(traffic?.status!=="reported")return {action:"await_measurement",searchViews:null,suggestedViews:null};
 const read=type=>{const row=traffic.rows?.find(r=>r[0]===type);return row&&row[1]!==null&&row[1]!==""&&Number.isFinite(Number(row[1]))&&Number(row[1])>=0?Number(row[1]):null;};
 const searchViews=read("YT_SEARCH"),suggestedViews=read("RELATED_VIDEO");
 return {searchViews,suggestedViews,action:searchViews===null||suggestedViews===null?"insufficient_source_data":searchViews<suggestedViews?"search_alignment_review":suggestedViews<searchViews?"related_audience_review":"no_preferred_change",requiresExactApproval:true,causalAttribution:false};
}
// Weight daily retention by actual views, rather than averaging daily percentages.
export function viewGrowthDiagnosis(watch){
 if(watch?.status!=="reported")return {status:"await_measurement"};
 const rows=Array.isArray(watch.rows)?watch.rows:[];
 let views=0,seconds=0,percent=0,measured=0;
 for(const row of rows){
  if([row[1],row[3],row[4]].some(v=>v==null||v===""))continue;
  const [n,d,p]=[row[1],row[3],row[4]].map(Number);
  if(![n,d,p].every(Number.isFinite)||n<=0||d<0||p<0)continue;
  views+=n;seconds+=n*d;percent+=n*p;measured++;
 }
 if(!views)return {status:"insufficient_data",views:0};
 const averageSeconds=seconds/views,averagePercentage=percent/views;
 return {status:views<100?"small_sample":"measured",views,measuredDays:measured,averageSeconds,averagePercentage,
  recommendation:averagePercentage<10?"review_opening_and_title_content_alignment":"review_search_and_suggested_discovery",
  automaticEdit:false,causalAttribution:false};
}

export function organicGrowthPlan({traffic,watch,searchTerms,suggestedBy,engagement}={}){
 const diagnosis=viewGrowthDiagnosis(watch);
 const source=type=>{const v=traffic?.rows?.find(r=>r[0]===type)?.[1];return v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);};
 const actions=[];
 if(diagnosis.averagePercentage!=null&&diagnosis.averagePercentage<10)actions.push({priority:1,action:"opening_review",requiresCreator:true});
 if(searchTerms?.length)actions.push({priority:2,action:"search_alignment",evidence:searchTerms.slice(0,5),requiresExactApproval:true});
 if(suggestedBy?.length)actions.push({priority:3,action:"suggested_audience_alignment",evidence:suggestedBy.slice(0,5),requiresExactApproval:true});
 actions.push({priority:4,action:"thumbnail_review",requiresCreator:true});
 return {discovery:{search:source("YT_SEARCH"),suggested:source("RELATED_VIDEO"),browse:source("SUBSCRIBER")},diagnosis,engagement:engagement?.status==="reported"?engagement.rows:null,actions,impressions:null,ctr:null,automaticRecommendationControl:false,causalAttribution:false};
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
 async function report(dimensions,metrics,source){try{const q=new URLSearchParams({ids:"channel==MINE",startDate,endDate,filters:"video=="+videoId+(source?";insightTrafficSourceType=="+source:""),dimensions,metrics,...(source?{maxResults:"10",sort:"-views"}:{})});const r=await fetcher("https://youtubeanalytics.googleapis.com/v2/reports?"+q,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)return {status:"unavailable",httpStatus:r.status,rows:null};const j=await r.json();return {status:"reported",columns:j.columnHeaders||[],rows:j.rows||[]};}catch{return {status:"unavailable",rows:null};}}
 /** YouTube reports suggesting videos by ID only, so their public titles are looked up. */
 async function titles(rows){
  const ids=(rows||[]).map(r=>r[0]).filter(id=>/^[\w-]{11}$/.test(id));
  if(!ids.length)return rows?[]:null;
  try{const r=await fetcher("https://www.googleapis.com/youtube/v3/videos?"+new URLSearchParams({part:"snippet",id:ids.join(",")}),{headers,signal:AbortSignal.timeout(10000)});
   const names=new Map(((r.ok?await r.json():{}).items||[]).map(v=>[v.id,v.snippet?.title]));
   return rows.filter(row=>names.get(row[0])).map(row=>({id:row[0],title:names.get(row[0]),views:Number(row[1])}));
  }catch{return [];}
 }
 const [traffic,watch,retention,searchTerms,suggestedBy,engagement]=await Promise.all([report("insightTrafficSourceType","views,estimatedMinutesWatched"),report("day","views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage"),report("elapsedVideoTimeRatio","audienceWatchRatio,relativeRetentionPerformance"),report("insightTrafficSourceDetail","views","YT_SEARCH"),report("insightTrafficSourceDetail","views","RELATED_VIDEO"),report("day","likes,comments,subscribersGained,subscribersLost")]);
 const suggestedTitles=await titles(suggestedBy.rows);
 return {checkedAt,startDate,endDate,status:[traffic,watch,retention].every(r=>r.status==="reported")?"reported":[traffic,watch,retention].some(r=>r.status==="reported")?"partial":"unavailable",traffic,watch,retention,searchTerms:searchTerms.rows,suggestedBy:suggestedTitles,organicGrowth:organicGrowthPlan({traffic,watch,searchTerms:searchTerms.rows,suggestedBy:suggestedTitles,engagement}),strategy:strategyFromTraffic(traffic),viewGrowthDiagnosis:viewGrowthDiagnosis(watch)};
 }catch{return {checkedAt,status:"unavailable"};}
}
