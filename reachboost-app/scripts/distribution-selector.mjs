// Distribution capability is distinct from audience relevance and publication consent.
export function selectDistribution({accounts=[],policy=null,promotions=[],platform,trackingReady=false,now=Date.now()}={}){
 const candidates=accounts.map(a=>{
 const id=String(a.id);
 const active=Date.parse(a.token_expires_at)>now;
 const approved=!!policy&&String(policy.account_id)===id&&!policy.revoked_at&&Date.parse(policy.expires_at)>now;
 const history=promotions.filter(p=>String(p.account_id)===id&&p.status==="published"&&p.tracking_enabled===true&&now-Date.parse(p.published_at)>=172800000&&p.referral_48h!=null);
 const requests=history.reduce((n,p)=>n+Number(p.referral_48h),0);
 const eligible=active&&approved&&trackingReady&&["YouTube","LinkedIn"].includes(platform);
 return {channel:"LinkedIn",destination:"authorized member profile",accountId:id,active,approved,eligible,experiments:history.length,referralRequests:history.length?requests:null,requestsPerExperiment:history.length?requests/history.length:null,reason:!active?"expired account":!approved?"no active exact-message approval":!trackingReady?"tracking unavailable":!eligible?"unsupported content platform":"eligible"};
 });
 const eligible=candidates.filter(c=>c.eligible).sort((a,b)=>(b.requestsPerExperiment??-1)-(a.requestsPerExperiment??-1)||b.experiments-a.experiments||a.accountId.localeCompare(b.accountId));
 return {candidates,selected:eligible[0]||null,basis:eligible.length===0?"no eligible authorized destination":eligible.length===1?"only eligible destination":eligible.every(c=>c.experiments>0)?"observed 48-hour referral requests per experiment; not conversions":"insufficient comparable evidence",otherSurfaces:[{channel:"YouTube",destination:"community posts",eligible:false,reason:"No implemented authorized publishing endpoint"},{channel:"YouTube",destination:"public comments",eligible:false,reason:"Research only; no unsolicited promotional comments"},{channel:"LinkedIn",destination:"groups and third-party discussions",eligible:false,reason:"No verified posting permission or implemented publisher"}]};
}
