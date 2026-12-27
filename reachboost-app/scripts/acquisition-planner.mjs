import {words,audienceFit,researchPlatform} from "./growth-intelligence.mjs";
const DAY=86400000;
export function planAcquisition({topic,title,opportunities=[],promotions=[],optimization,now=Date.now()}){
 const terms=new Set(words([topic,title].filter(Boolean).join(" ")));
 const ranked=opportunities.filter(o=>typeof o.title==="string"&&typeof o.url==="string").map(o=>{
 const matched=[...new Set(words(o.title+" "+(Array.isArray(o.tags)?o.tags.join(" "):"")))].filter(t=>terms.has(t));
 const intent=/\?|\b(how|why|help|error|debug|fix)\b/i.test(o.title)?"problem_solving":/\b(compare|versus|vs|alternative|best)\b/i.test(o.title)?"comparison":"topic_interest";
 return {title:o.title,url:o.url,platform:o.platform||"unknown",matched,intent,score:Math.round(100*audienceFit(title||topic,o.title)),permission:"unverified",execution:"research_only"};
 }).filter(o=>o.score>0&&researchPlatform(o.url)).sort((a,b)=>b.score-a.score).slice(0,10);
 const segments=Object.entries(ranked.reduce((a,o)=>{const k=o.platform+":"+o.intent;a[k]=(a[k]||0)+1;return a;},{})).map(([segment,evidenceCount])=>({segment,evidenceCount,verifiedAudience:false}));
 const published=promotions.filter(p=>p.status==="published").sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
 const pending=promotions.some(p=>["approved","processing","uncertain"].includes(p.status));
 const latest=published[0];
 const changes=optimization?.performance?.changes;
 const mature=latest&&now-Date.parse(latest.published_at)>=2*DAY;
 const tracked=latest?.tracking_enabled===true;
 const measured=published.filter(p=>p.tracking_enabled===true&&now-Date.parse(p.published_at)>=2*DAY);
 const sources=Object.values(measured.reduce((a,p)=>{const channel=p.channel||"LinkedIn";const s=a[channel]||={channel,experiments:0,referralRequests:0};s.experiments++;s.referralRequests+=Number(p.referral_requests||0);return a;},{}));
 const zeroGrowth=Boolean(mature&&tracked&&Number(latest.referral_48h)===0);
 let state="approval_required";
 if(pending)state="await_existing_action";
 else if(promotions.length>=9)state="experiment_limit_reached";
 else if(latest&&!mature)state="await_measurement";
 else if(latest&&!tracked)state="attribution_unavailable";
 else if(zeroGrowth)state="alternative_strategy_required";
 else if(latest)state="review_measured_outcome";
 const angle=ranked[published.length%Math.max(1,ranked.length)]?.matched.join(" ")||[...terms].slice(0,5).join(" ");
 const eligible=!pending&&promotions.length<9&&(!latest||mature);
 return {checkedAt:new Date(now).toISOString(),state,segments,opportunities:ranked,sourcePerformance:sources,channelSelection:{channel:"LinkedIn",basis:"Default for a single post; an approved plan picks the channel from measured clicks"},publicationCount:published.length,observedViewChange:changes?.views??null,referralRequests:tracked?Number(latest.referral_requests||0):null,nextEligibleAt:latest?new Date(Date.parse(latest.published_at)+2*DAY).toISOString():null,nextAction:eligible?{channel:"LinkedIn",kind:"review_new_promotional_angle",angle,requiresExactApproval:true,reason:latest&&!tracked?"Enable measurable referral tracking before another experiment":"Review relevance and avoid repeated identical promotion"}:null,automaticCommunityPosting:false,causalAttribution:false};
}

