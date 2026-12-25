import {words} from "./growth-intelligence.mjs";
const DAY=86400000;
export function planAcquisition({topic,title,opportunities=[],promotions=[],optimization,now=Date.now()}){
 const terms=new Set(words([topic,title].filter(Boolean).join(" ")));
 const ranked=opportunities.filter(o=>typeof o.title==="string"&&typeof o.url==="string").map(o=>{
 const matched=[...new Set(words(o.title+" "+(Array.isArray(o.tags)?o.tags.join(" "):"")))].filter(t=>terms.has(t));
 return {title:o.title,url:o.url,matched,score:matched.length,permission:"unverified",execution:"research_only"};
 }).filter(o=>o.score>=2).sort((a,b)=>b.score-a.score).slice(0,10);
 const published=promotions.filter(p=>p.status==="published");
 const pending=promotions.some(p=>["approved","processing","uncertain"].includes(p.status));
 const latest=published.sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))[0];
 const changes=optimization?.performance?.changes;
 const mature=latest&&now-Date.parse(latest.published_at)>=DAY;
 const tracked=latest?.tracking_enabled===true;
 const zeroGrowth=mature&&changes?.views===0;
 let state="approval_required";
 if(pending)state="await_existing_action";
 else if(latest&&!mature)state="await_measurement";
 else if(latest&&!tracked)state="attribution_unavailable";
 else if(zeroGrowth)state="alternative_strategy_required";
 else if(latest)state="review_measured_outcome";
 const angle=ranked[0]?.matched.join(" ")||[...terms].slice(0,5).join(" ");
 return {checkedAt:new Date(now).toISOString(),state,opportunities:ranked,publicationCount:published.length,observedViewChange:changes?.views??null,referralRequests:tracked?Number(latest.referral_requests||0):null,nextAction:pending||latest&&!mature?null:{channel:"LinkedIn",kind:"review_new_promotional_angle",angle,requiresExactApproval:true,reason:latest&&!tracked?"Enable measurable referral tracking before another experiment":"Review relevance and avoid repeated identical promotion"},automaticCommunityPosting:false,causalAttribution:false};
}
