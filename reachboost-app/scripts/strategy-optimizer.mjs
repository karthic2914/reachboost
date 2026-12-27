import {words} from "./growth-intelligence.mjs";
const DAY=86400000;
const numeric=x=>x===null||x===undefined||x===""?null:Number.isFinite(Number(x))?Number(x):null;
export function optimizeStrategy({intelligence,visibility,opportunities=[],history=[],promotions=[],objectives=[],previous=null,now=Date.now()}){
 const rows=history.filter(r=>Number.isFinite(Date.parse(r.recorded_at))).sort((a,b)=>Date.parse(a.recorded_at)-Date.parse(b.recorded_at));
 const latest=rows.at(-1);
 const baseline=latest&&rows.filter(r=>Date.parse(r.recorded_at)<=Date.parse(latest.recorded_at)-DAY).at(-1);
 const elapsed=baseline?(Date.parse(latest.recorded_at)-Date.parse(baseline.recorded_at))/DAY:null;
 const changes={};
 for(const metric of ["views","likes","comments","subscribers"]){const a=numeric(baseline?.[metric]),b=numeric(latest?.[metric]);changes[metric]=a===null||b===null?null:b-a;}
 const fresh=visibility&&now-Date.parse(visibility.checkedAt)<=2*DAY;
 const samples=new Map((fresh?visibility.samples||[]:[]).filter(s=>s.status==="sampled").map(s=>[s.query,s]));
 const priorities=intelligence.ranked.map(k=>{
 const terms=new Set(words(k.phrase));
 const matches=opportunities.filter(o=>{const other=new Set(words(o.title+" "+(o.tags||[]).join(" ")));return [...terms].every(t=>other.has(t));});
 const sample=samples.get(k.phrase);
 const audienceEvidence=Math.min(6,matches.length);
 const visibilityEvidence=sample?(sample.rank===null?0:Math.max(0,6-sample.rank/5)):0;
 return {...k,priority:Math.round((k.score+audienceEvidence+visibilityEvidence)*100)/100,matchingDiscussions:matches.length,sampledRank:sample?.rank??null,searchStatus:sample?"sampled":"not_sampled"};
 }).sort((a,b)=>b.priority-a.priority||a.phrase.localeCompare(b.phrase));
 const eligible=priorities.filter(k=>words(k.phrase).length>=2);
 const queries=[];
 function add(k){if(!k||queries.includes(k.phrase))return;const terms=new Set(words(k.phrase));if(queries.some(q=>{const other=new Set(words(q));return [...terms].every(t=>other.has(t))||[...other].every(t=>terms.has(t));}))return;queries.push(k.phrase);}
 for(const k of eligible){if(queries.length>=2)break;add(k);}
 const lastExplored=previous?.explorationQuery;
 const unexplored=eligible.filter(k=>!samples.has(k.phrase)&&k.phrase!==lastExplored);
 for(const k of [...unexplored,...eligible]){if(queries.length>=3)break;add(k);}
 if(!queries.length)queries.push(...intelligence.queries.slice(0,3));
 const measured=promotions.filter(p=>p.status==="published"&&p.tracking_enabled===true&&Number.isFinite(Date.parse(p.published_at))&&now-Date.parse(p.published_at)>=2*DAY&&numeric(p.referral_48h)!==null);
 const referralRequests=measured.reduce((sum,p)=>sum+(numeric(p.referral_48h)||0),0);
 const actions=[];
 if(objectives.includes("visibility")||!objectives.length)actions.push({type:"search",action:"sample_next_queries",queries});
 if(objectives.includes("audience")||!objectives.length)actions.push({type:"audience",action:"refresh_relevant_discussions",queries});
 if(objectives.includes("engagement"))actions.push({type:"engagement",action:"review_content_questions",reason:"Use relevant audience questions to guide future content; no automated comments."});
 if(objectives.includes("followers"))actions.push({type:"followers",action:"review_channel_value_proposition",reason:"Subscriber counts are channel-level, not video attribution."});
 if(measured.length)actions.push({type:"distribution",action:"review_measured_promotions",referralRequests,measuredPromotions:measured.length,reason:"Referral requests are not unique viewers or verified conversions."});
 else actions.push({type:"distribution",action:"await_measurable_authorized_distribution"});
 return {generatedAt:new Date(now).toISOString(),priorities,nextQueries:queries,explorationQuery:queries[2]||null,performance:{status:baseline?"observed":"insufficient_history",elapsedDays:elapsed,changes,referralRequests,measuredPromotions:measured.length,causalAttribution:false},actions,scope:"Automatically optimizes research priorities; external publication and metadata edits require authorization."};
}

