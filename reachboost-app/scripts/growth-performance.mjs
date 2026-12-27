// A HEAD probe validates the actual public redirect without producing a click.
export async function checkReferral({base,slug,destination,fetcher=fetch,now=Date.now()}={}){
 const checkedAt=new Date(now).toISOString();
 if(!base)return {status:"configuration_missing",checkedAt};
 if(!/^[a-f0-9]{12}$/.test(slug||""))return {status:"no_tracked_link",checkedAt};
 try{
  const url=new URL("/r/"+slug,base);
  const r=await fetcher(url,{method:"HEAD",redirect:"manual",headers:{"User-Agent":"ReachBoost health monitor"},signal:AbortSignal.timeout(7000)});
  const location=r.headers.get("location");
  const ok=[301,302,303,307,308].includes(r.status)&&location&&new URL(location,url).href===new URL(destination).href;
  return {status:ok?"redirect_ok":"redirect_failed",checkedAt,httpStatus:r.status};
 }catch{return {status:"redirect_unavailable",checkedAt};}
}
const number=v=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))?Number(v):null;
const valid=n=>n!==null&&n>=0;

// Separate public totals, delayed owner reports and observed referrals. None implies causation.
export function growthPerformance({goals=[],promotions=[],analytics,tracking,now=Date.now()}={}){
 const metrics=goals.map(g=>{
  const baseline=number(g.baseline), latest=number(g.latest), target=number(g.target);
  const change=baseline===null||latest===null?null:latest-baseline;
  return {metric:g.metric,target,change,remaining:change===null||target===null?null:Math.max(0,target-change),source:g.metric==="subscribers"?"channel total (not per-video attribution)":g.metric==="clicks"?"tracked links":["views","likes","comments"].includes(g.metric)?"YouTube public statistics":"not currently measured",status:change===null?"awaiting_measurement":change>=target?"achieved":"in_progress"};
 });
 const mature=promotions.filter(p=>p.status==="published"&&p.tracking_enabled===true&&Number.isFinite(Date.parse(p.published_at))&&now-Date.parse(p.published_at)>=172800000&&number(p.referral_48h)!==null);
 const requests=mature.length?mature.reduce((n,p)=>n+number(p.referral_48h),0):null;
 const report=analytics?.organicGrowth, watch=analytics?.viewGrowthDiagnosis;
 const engagement=report?.engagement;
 const conversion={likes:null,comments:null,subscribersGained:null,subscribersLost:null,views:watch?.views??null,from:analytics?.startDate??null,to:analytics?.endDate??null};
 // Both owner reports use the same day dimension and reporting interval. Missing rows are unknown.
 if(Array.isArray(engagement)&&engagement.length){
  for(const [i,key] of ["likes","comments","subscribersGained","subscribersLost"].entries()){
   const values=engagement.map(r=>number(r[i+1]));
   if(values.every(valid))conversion[key]=values.reduce((a,b)=>a+b,0);
  }
 }
 const actions=[];
 const add=(stage,text)=>actions.push({stage,text});
 if(tracking?.status==="redirect_failed"||tracking?.status==="redirect_unavailable")add("Distribution","Tracked redirect is not verified. Fix the link before sharing another post.");
 else if(tracking?.status==="configuration_missing")add("Distribution","Configure a permanent public HTTPS address for tracked links.");
 else if(requests===0)add("Distribution","No recorded clicks after the full 48-hour window. Verify the published post contains its tracked link; test a different approved audience or message, not the same post again.");
 else if(requests===null)add("Distribution","Wait for the first complete 48-hour tracked-post window before judging distribution.");
 else add("Distribution","Compare completed 48-hour referral windows; use the better approved account, without assuming clicks are viewers.");
 if(watch?.averagePercentage!=null&&watch.averagePercentage<35)add("Retention","Average watched is "+Math.round(watch.averagePercentage)+"% ("+watch.views+" measured views). Show the result in the opening 15 seconds; make the title and thumbnail match the video. "+(watch.views<100?"Small sample: treat this as a test, not a conclusion.":""));
 else if(watch?.averagePercentage==null)add("Retention","Connect YouTube owner analytics or wait for reported watch data.");
 if(conversion.comments===0||metrics.some(g=>g.metric==="comments"&&g.status==="in_progress"))add("Engagement","Pin one relevant question on your own video and respond personally to genuine comments.");
 if(conversion.likes===0||metrics.some(g=>g.metric==="likes"&&g.status==="in_progress"))add("Engagement","Deliver the promised result before asking viewers to like the video if it helped.");
 if(conversion.subscribersGained===0||metrics.some(g=>g.metric==="subscribers"&&g.status==="in_progress"))add("Subscribers","Give viewers a specific reason to subscribe: describe the next related tutorial and add a relevant end screen or playlist.");
 if(!actions.some(a=>a.stage==="Subscribers"))add("Subscribers","Review video-level subscriber gains and losses, when available; channel totals do not establish which promotion converted.");
 return {metrics,conversion,tracking:tracking??null,completedPosts:mature.length,referralRequests:requests,actions,causalAttribution:false};
}
