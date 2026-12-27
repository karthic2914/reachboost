import {acquisitionEffectiveness,chooseVariant,destinationKey,POSTS_PER_DESTINATION,WINDOW} from "./acquisition-effectiveness.mjs";
// Distribution capability is distinct from audience relevance and publication consent.
const PLATFORMS=["YouTube","LinkedIn","Facebook","Website","Blog"];
const CAMPAIGN_GAP=86400000;
const inflight=["approved","processing","uncertain"];

/** Destinations the owner approved. Plans saved before several channels existed hold one LinkedIn account. */
export function policyDestinations(policy){
 if(!policy)return [];
 if(Array.isArray(policy.destinations)&&policy.destinations.length)return policy.destinations.map(d=>({channel:d.channel,accountId:String(d.accountId)}));
 return policy.account_id==null?[]:[{channel:"LinkedIn",accountId:String(policy.account_id)}];
}

/**
 * Picks where to post next: try each approved place once, then favour the one with most clicks per post,
 * and stop using places that do not work.
 */
export function selectDistribution({accounts=[],policy=null,promotions=[],history=[],platform,trackingReady=false,now=Date.now()}={}){
 const live=!!policy&&!policy.revoked_at&&Date.parse(policy.expires_at)>now;
 const approvedKeys=new Set(live?policyDestinations(policy).map(destinationKey):[]);
 const effectiveness=acquisitionEffectiveness(promotions,now);
 const past=acquisitionEffectiveness(history,now).sources;
 const candidates=accounts.map(a=>{
  const channel=a.channel||"LinkedIn",accountId=String(a.id),key=destinationKey({channel,accountId});
  const active=!a.disabled_at&&(a.token_expires_at==null?channel!=="LinkedIn":Date.parse(a.token_expires_at)>now);
  const approved=approvedKeys.has(key);
  const own=promotions.filter(p=>destinationKey(p)===key);
  const posts=own.filter(p=>p.status==="published");
  const last=Math.max(0,...posts.map(p=>Date.parse(p.published_at)||0));
  const source=effectiveness.sources.find(s=>s.key===key);
  const measurable=posts.filter(p=>p.tracking_enabled===true).length;
  const other=history.filter(p=>destinationKey(p)===key);
  const busy=other.some(p=>inflight.includes(p.status)||(p.status==="published"&&now-Date.parse(p.published_at)<WINDOW));
  const seen=new Set(other.map(p=>p.commentary?.trim().toLowerCase()));
  const score=past.find(s=>s.key===key);
  const next=Array.isArray(policy?.variants)?chooseVariant(policy.variants.filter(v=>!seen.has(v.commentary.trim().toLowerCase())),promotions,effectiveness,{channel,accountId}):undefined;
  const reason=!active?"expired account":!approved?"no active exact-message approval":!trackingReady?"tracking unavailable":!PLATFORMS.includes(platform)?"unsupported content platform"
   :own.some(p=>inflight.includes(p.status))?"waiting for an earlier post":own.some(p=>p.status==="failed")?"failed post needs review"
   :posts.length>=POSTS_PER_DESTINATION?"post limit reached":source?.verdict==="unsuccessful"?"stopped: "+source.verdictReason.toLowerCase()
   :busy?"another video is pending or was shared within 48 hours":now-last<WINDOW?"measuring the latest post":next===null?"no unused approved message":"eligible";
  return {historyRate:score?.requestsPerExperiment??null,channel,destination:"authorized member profile",key,accountId,active,approved,eligible:reason==="eligible",verdict:source?.verdict||(measurable?"measuring":"untested"),experiments:source?.experiments||0,referralRequests:source?source.requests:null,requestsPerExperiment:source?source.requestsPerExperiment:null,next:next||null,reason};
 });
 const byResult=(a,b)=>(b.requestsPerExperiment??-1)-(a.requestsPerExperiment??-1)||b.experiments-a.experiments||a.key.localeCompare(b.key);
 const eligible=candidates.filter(c=>c.eligible);
 const untested=eligible.filter(c=>c.experiments===0).sort((a,b)=>(b.historyRate??0)-(a.historyRate??0)||a.key.localeCompare(b.key));
 const tested=eligible.filter(c=>c.experiments>0).sort(byResult);
 const recent=promotions.some(p=>p.channel!=="Community"&&p.status==="published"&&now-Date.parse(p.published_at)<CAMPAIGN_GAP);
 const pending=promotions.some(p=>p.channel!=="Community"&&inflight.includes(p.status));
 // A first tracked experiment on an independent approved destination need not wait for another account.
 const fresh=untested.find(c=>!promotions.some(p=>destinationKey(p)===c.key&&p.status==="published"))||null;
 const choice=recent?fresh:(untested[0]||tested[0]||null);
 const cooling=recent&&!fresh;
 const approved=candidates.filter(c=>c.approved);
 const stopped=approved.filter(c=>c.reason.startsWith("stopped"));
 const state=!live?"no_active_plan":!trackingReady?"tracking_unavailable":pending?"post_in_progress":cooling?"campaign_cooldown":!choice&&approved.some(c=>c.reason.startsWith("another video"))?"campaign_cooldown":choice?(untested.length?"exploring":"favouring_best_place"):approved.some(c=>c.reason==="failed post needs review")?"needs_review":approved.some(c=>c.reason==="measuring the latest post")?"measuring":approved.length&&stopped.length===approved.length?"all_places_unsuccessful":"plan_finished";
 const selected=pending||cooling?null:choice;
 return {candidates,selected,state,stopped:stopped.map(c=>c.key),
  basis:!eligible.length?"no eligible authorized destination":eligible.length===1?"only eligible destination":untested.length?"untested for this video, ranked by earlier YouTube campaigns’ 48-hour referral requests per post":"observed 48-hour referral requests per experiment; not conversions",
  otherSurfaces:[{channel:"YouTube",destination:"community posts",eligible:false,reason:"No implemented authorized publishing endpoint"},{channel:"YouTube",destination:"public comments",eligible:false,reason:"Research only; no unsolicited promotional comments"},{channel:"Community",destination:"groups and third-party discussions",eligible:false,reason:"You post there yourself with a tracked link, after checking the rules"}]};
}
