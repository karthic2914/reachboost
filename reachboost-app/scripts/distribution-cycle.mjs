import {acquisitionEffectiveness} from "./acquisition-effectiveness.mjs";
import {selectDistribution} from "./distribution-selector.mjs";

export function trackingBase(value=process.env.REACHBOOST_PUBLIC_URL||(process.env.RAILWAY_PUBLIC_DOMAIN&&"https://"+process.env.RAILWAY_PUBLIC_DOMAIN)){
 try{const u=new URL(value||"");return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.hostname!=="localhost"&&!u.hostname.endsWith(".app.github.dev")?u:null;}catch{return null;}
}

/** Everything needed to judge a campaign's places. Also used by the dashboard, so both always agree. */
export async function loadDistribution(client,campaignId,{publicUrl,now=Date.now()}={}){
 const campaign=(await client.query("SELECT c.platform,c.growth_state,c.growth_ends_at,ci.metadata->'growthPerformance'->'tracking' AS tracking FROM campaigns c LEFT JOIN content_intelligence ci ON ci.campaign_id=c.id WHERE c.id=$1",[campaignId])).rows[0];
 if(!campaign)return null;
 const accounts=(await client.query(`SELECT id,'LinkedIn' AS channel,display_name AS label,token_expires_at,NULL::timestamptz AS disabled_at FROM linkedin_accounts
  UNION ALL SELECT id,channel,handle,NULL,disabled_at FROM channel_accounts ORDER BY channel,id`)).rows;
 const policy=(await client.query("SELECT account_id,destinations,approved_at,expires_at,revoked_at,variants FROM acquisition_policies WHERE campaign_id=$1",[campaignId])).rows[0]||null;
 const promotions=(await client.query(`SELECT p.id,p.channel,p.commentary,p.account_id,p.channel_account_id,p.place_name,p.place_url,p.slug,p.status,p.last_error,p.created_at,p.published_at,p.external_post_id,p.tracking_enabled,p.acquisition_policy,
  (SELECT count(*) FROM promotion_referrals r WHERE r.action_id=p.id) AS clicks,
  (SELECT count(*) FROM promotion_referrals r WHERE r.action_id=p.id AND r.clicked_at>=p.published_at AND r.clicked_at<p.published_at+interval '48 hours') AS referral_48h
  FROM promotion_actions p WHERE p.campaign_id=$1 ORDER BY p.id`,[campaignId])).rows;
 // Compare other YouTube campaigns in this workspace using completed 48-hour windows.
 const history=campaign.platform==="YouTube" ? (await client.query(`SELECT p.channel,p.account_id,p.channel_account_id,p.status,p.published_at,p.tracking_enabled,p.commentary,
   (SELECT count(*) FROM promotion_referrals r WHERE r.action_id=p.id AND r.clicked_at>=p.published_at AND r.clicked_at<p.published_at+interval '48 hours') AS referral_48h
   FROM promotion_actions p JOIN campaigns c ON c.id=p.campaign_id
   WHERE p.campaign_id<>$1 AND c.platform='YouTube' AND p.channel IN ('LinkedIn','Bluesky','Mastodon')
   AND (p.status IN ('approved','processing','uncertain') OR (p.status='published' AND p.published_at>=now()-interval '30 days'))`,[campaignId])).rows : [];
 const trackingFailed=["redirect_failed","redirect_unavailable"].includes(campaign.tracking?.status)&&now-Date.parse(campaign.tracking.checkedAt)<2*3600000;
 const distribution=selectDistribution({accounts,policy,promotions,history,platform:campaign.platform,trackingReady:!!trackingBase(publicUrl)&&!trackingFailed,now});
 return {campaign,accounts,policy,promotions,distribution,effectiveness:acquisitionEffectiveness(promotions,now)};
}

/** Queues at most one exact, preapproved message. Publishing rechecks the approval again. */
export async function runDistribution(client,campaignId,options={}){
 // The worker holds its transaction through insertion. Serialize the eligibility check across workers.
 await client.query("SELECT pg_advisory_xact_lock(824611)");
 const loaded=await loadDistribution(client,campaignId,options);
 if(!loaded)return null;
 const {distribution,effectiveness}=loaded,choice=distribution.selected,nextExperiment=choice?.next||null;
 await client.query("UPDATE content_intelligence SET metadata=metadata||$2::jsonb WHERE campaign_id=$1",[campaignId,JSON.stringify({distribution,effectiveness,nextExperiment})]);
 let queued=null;
 if(choice&&nextExperiment){
  const linkedin=choice.channel==="LinkedIn";
  queued=(await client.query(`INSERT INTO promotion_actions(campaign_id,channel,account_id,channel_account_id,title,commentary,status,approved_at,tracking_enabled,acquisition_policy)
   SELECT p.campaign_id,$2,$3::bigint,$4::bigint,$5,$6,'approved',p.approved_at,true,true FROM acquisition_policies p JOIN campaigns c ON c.id=p.campaign_id
   WHERE p.campaign_id=$1 AND p.revoked_at IS NULL AND p.expires_at>NOW() AND c.growth_state NOT IN ('paused','stopped','completed','goal_achieved')
   ON CONFLICT DO NOTHING RETURNING id`,[campaignId,choice.channel,linkedin?choice.accountId:null,linkedin?null:choice.accountId,nextExperiment.variant.title,nextExperiment.variant.commentary])).rows[0]?.id||null;
 }
 return {...loaded,queued};
}

/** Click goals count from the moment the goal was started. */
export async function updateClickGoals(client){
 await client.query(`UPDATE campaign_goals g SET baseline=0,source='tracked_links',measured_at=NOW(),latest=(SELECT count(*) FROM promotion_referrals r JOIN promotion_actions p ON p.id=r.action_id WHERE p.campaign_id=g.campaign_id AND r.clicked_at>=c.growth_started_at AND (c.growth_ends_at IS NULL OR r.clicked_at<=c.growth_ends_at))
  FROM campaigns c WHERE c.id=g.campaign_id AND g.metric='clicks' AND c.growth_state='running'`);
}

