// Comparable referral windows; requests are not verified human views.
export function acquisitionEffectiveness(actions=[],now=Date.now()){
 const mature=actions.filter(a=>a.status==="published"&&a.tracking_enabled===true&&Number.isFinite(Date.parse(a.published_at))&&now-Date.parse(a.published_at)>=172800000&&a.referral_48h!=null);
 const groups=new Map();
 for(const a of mature){const key=a.channel+":"+a.account_id;const g=groups.get(key)||{channel:a.channel,accountId:String(a.account_id),experiments:0,requests:0};g.experiments++;g.requests+=Number(a.referral_48h);groups.set(key,g);}
 const sources=[...groups.values()].map(g=>({...g,requestsPerExperiment:g.requests/g.experiments})).sort((a,b)=>b.requestsPerExperiment-a.requestsPerExperiment);
 return {windowHours:48,metric:"filtered referral requests",sources,measuredActions:mature.length,unmeasuredActions:actions.filter(a=>a.status==="published").length-mature.length,status:mature.length?"measured":"unavailable",bestObserved:sources.length>1?sources[0]:null,causalAttribution:false,actions:mature.map(a=>({id:String(a.id),commentary:a.commentary,requests:Number(a.referral_48h)}))};
}
export function chooseVariant(variants=[],actions=[],effectiveness){
 const used=new Set(actions.map(a=>a.commentary));
 const available=variants.filter(v=>!used.has(v.commentary));
 if(!available.length)return null;
 // No invented prediction: after a measured zero, explore a different approved message.
 const zero=effectiveness?.actions?.some(a=>a.requests===0);
 return {variant:available[0],reason:zero?"explore unused approved variant after zero measured referrals":"explore unused approved variant",provenImprovement:false};
}
