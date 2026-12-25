// Compares places using clicks in the first 48 hours after each post. Clicks are filtered link requests, not verified people.
export const WINDOW=172800000;
export const POSTS_PER_DESTINATION=3;
const MIN_COMPARISON_CLICKS=10;

/** The same place always gets the same key: a connected account, or a named community. */
export function destinationKey(a){
 if(a.channel==="Community")return "Community:"+String(a.place_name||"").trim().toLowerCase();
 return (a.channel||"LinkedIn")+":"+String(a.accountId??a.channel_account_id??a.account_id);
}
const isMature=(a,now)=>a.status==="published"&&a.tracking_enabled===true&&Number.isFinite(Date.parse(a.published_at))&&now-Date.parse(a.published_at)>=WINDOW&&a.referral_48h!=null;

export function acquisitionEffectiveness(actions=[],now=Date.now()){
 const mature=actions.filter(a=>isMature(a,now));
 const groups=new Map();
 for(const a of mature){
  const key=destinationKey(a);
  const g=groups.get(key)||{key,channel:a.channel,accountId:a.channel==="Community"?null:String(a.channel_account_id??a.account_id),place:a.place_name||null,experiments:0,requests:0};
  g.experiments++;g.requests+=Number(a.referral_48h);groups.set(key,g);
 }
 const sources=[...groups.values()].map(g=>({...g,requestsPerExperiment:g.requests/g.experiments})).sort((a,b)=>b.requestsPerExperiment-a.requestsPerExperiment);
 for(const s of sources)Object.assign(s,verdict(s,sources));
 return {windowHours:48,metric:"filtered referral requests",sources,measuredActions:mature.length,unmeasuredActions:actions.filter(a=>a.status==="published").length-mature.length,status:mature.length?"measured":"unavailable",bestObserved:sources.length>1&&sources[0].requests>0?sources[0]:null,causalAttribution:false,actions:mature.map(a=>({id:String(a.id),commentary:a.commentary,requests:Number(a.referral_48h)}))};
}

/** One quiet post is never enough to give up on a place; two are. */
function verdict(s,sources){
 if(s.requests===0)return s.experiments>=2?{verdict:"unsuccessful",verdictReason:"No clicks from "+s.experiments+" posts"}:{verdict:"weak",verdictReason:"No clicks from the first post"};
 const best=sources.find(o=>o.key!==s.key&&o.requests>=MIN_COMPARISON_CLICKS);
 if(best&&s.experiments>=2&&s.requestsPerExperiment<best.requestsPerExperiment/4)return {verdict:"unsuccessful",verdictReason:"Less than a quarter of the clicks per post of your best place"};
 return {verdict:"working",verdictReason:"Bringing clicks"};
}

const LIMITS={Bluesky:300,Mastodon:470,LinkedIn:3000};
export function fits(channel,text){
 const limit=LIMITS[channel];
 return limit!==undefined&&[...new Intl.Segmenter("en",{granularity:"grapheme"}).segment(String(text||""))].length<=limit;
}

/** Next approved message for one destination (or for the whole campaign when no destination is given). */
export function chooseVariant(variants=[],actions=[],effectiveness,destination){
 const own=destination?actions.filter(a=>destinationKey(a)===destinationKey(destination)):actions;
 const used=new Set(own.map(a=>a.commentary));
 const clicks=text=>(effectiveness?.actions||[]).filter(a=>a.commentary===text).reduce((n,a)=>n+a.requests,0);
 const available=variants.filter(v=>!used.has(v.commentary)&&(!destination||fits(destination.channel,v.commentary))).map((variant,position)=>({variant,position,clicks:clicks(variant.commentary)})).sort((a,b)=>b.clicks-a.clicks||a.position-b.position);
 if(!available.length)return null;
 const ownTexts=new Set(own.map(a=>a.commentary));
 const zero=effectiveness?.actions?.some(a=>a.requests===0&&ownTexts.has(a.commentary));
 return {variant:available[0].variant,reason:available[0].clicks>0?"reuse the approved message that brought clicks elsewhere":zero?"explore unused approved variant after zero measured referrals":"explore unused approved variant",provenImprovement:false};
}
