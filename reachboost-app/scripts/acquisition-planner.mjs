import {words} from "./growth-intelligence.mjs";
const DAY=86400000;
export function planAcquisition({topic,title,opportunities=[],promotions=[],optimization,now=Date.now()}){
 const terms=new Set(words([topic,title].filter(Boolean).join(" ")));
 const ranked=opportunities.filter(o=>typeof o.title==="string"&&typeof o.url==="string").map(o=>{
 const matched=[...new Set(words(o.title+" "+(Array.isArray(o.tags)?o.tags.join(" "):"")))].filter(t=>terms.has(t));
 const intent=/\?|\b(how|why|help|error|debug|fix)\b/i.test(o.title)?"problem_solving":/\b(compare|versus|vs|alternative|best)\b/i.test(o.title)?"comparison":"topic_interest";
 return {title:o.title,url:o.url,platform:o.platform||"unknown",matched,intent,score:matched.length+Math.max(0,Math.min(1,Number(o.relevance)||0)),permission:"unverified",execution:"research_only"};
 }).filter(o=>o.matched.length>=2).sort((a,b)=>b.score-a.score).slice(0,10);
 const segments=Object.entries(ranked.reduce((a,o)=>{const k=o.platform+":"+o.intent;a[k]=(a[k]||0)+1;return a;},{})).map(([segment,evidenceCount])=>({segment,evidenceCount,verifiedAudience:false}));
 const published=promotions.filter(p=>p.status==="published").sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
 const pending=promotions.some(p=>["approved","processing","uncertain"].includes(p.status));
 const latest=published[0];
 const changes=optimization?.performance?.changes;
 const mature=latest&&now-Date.parse(latest.published_at)>=2*DAY;
 const tracked=latest?.tracking_enabled===true;
 const measured=published.filter(p=>p.tracking_enabled===true&&now-Date.parse(p.published_at)>=2*DAY);
 const sources=measured.length?[{channel:"LinkedIn",experiments:measured.length,referralRequests:measured.reduce((n,p)=>n+Number(p.referral_requests||0),0)}]:[];
 const zeroGrowth=Boolean(mature&&changes?.views===0);
 let state="approval_required";
 if(pending)state="await_existing_action";
 else if(promotions.length>=3)state="experiment_limit_reached";
 else if(latest&&!mature)state="await_measurement";
 else if(latest&&!tracked)state="attribution_unavailable";
 else if(zeroGrowth)state="alternative_strategy_required";
 else if(latest)state="review_measured_outcome";
 const angle=ranked[published.length%Math.max(1,ranked.length)]?.matched.join(" ")||[...terms].slice(0,5).join(" ");
 const eligible=!pending&&promotions.length<3&&(!latest||mature);
 return {checkedAt:new Date(now).toISOString(),state,segments,opportunities:ranked,sourcePerformance:sources,channelSelection:{channel:"LinkedIn",basis:"Only implemented authorized publisher; comparative effectiveness unknown"},publicationCount:published.length,observedViewChange:changes?.views??null,referralRequests:tracked?Number(latest.referral_requests||0):null,nextEligibleAt:latest?new Date(Date.parse(latest.published_at)+2*DAY).toISOString():null,nextAction:eligible?{channel:"LinkedIn",kind:"review_new_promotional_angle",angle,requiresExactApproval:true,reason:latest&&!tracked?"Enable measurable referral tracking before another experiment":"Review relevance and avoid repeated identical promotion"}:null,automaticCommunityPosting:false,causalAttribution:false};
}
