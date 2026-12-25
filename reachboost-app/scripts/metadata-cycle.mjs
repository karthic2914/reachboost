import {FINAL_STEP,nextStep} from "./metadata-optimizer.mjs";
const same=(a,b)=>a.title===b.title&&a.description===b.description&&JSON.stringify(a.tags)===JSON.stringify(b.tags);

export async function loadMetadataPlan(client,campaignId){
 const plan=(await client.query("SELECT * FROM youtube_metadata_plans WHERE campaign_id=$1",[campaignId])).rows[0];
 if(!plan)return null;
 const actions=(await client.query("SELECT id,plan_step,status,applied_at,proposed_snippet,applied_snippet,last_error FROM youtube_metadata_actions WHERE campaign_id=$1 AND plan_step IS NOT NULL AND created_at>=$2 ORDER BY id",[campaignId,plan.approved_at])).rows;
 const readings=(await client.query("SELECT recorded_at,views FROM analytics WHERE campaign_id=$1 AND source='youtube' AND recorded_at>=$2::timestamptz-interval '30 days' ORDER BY recorded_at",[campaignId,plan.approved_at])).rows;
 const promotedAt=(await client.query("SELECT published_at FROM promotion_actions WHERE campaign_id=$1 AND status='published' AND published_at IS NOT NULL",[campaignId])).rows.map(r=>r.published_at);
 return {plan,actions,readings,promotedAt};
}
/** Queues at most one exact, approved change. The change is applied separately, after checking the video again. */
export async function runMetadataPlan(client,campaignId,now=Date.now()){
 const loaded=await loadMetadataPlan(client,campaignId);
 if(!loaded||loaded.plan.status!=="running")return null;
 const {plan,actions}=loaded,step=nextStep({...loaded,now});
 const finish=(status,result)=>client.query("UPDATE youtube_metadata_plans SET status=$2,result=COALESCE($3::jsonb,result) WHERE campaign_id=$1",[campaignId,status,result?JSON.stringify(result):null]);
 const live=actions.findLast(a=>a.status==="applied");
 const current=live?live.applied_snippet||live.proposed_snippet:plan.original_snippet;
 const queue=(snippet,number)=>client.query("INSERT INTO youtube_metadata_actions(video_id,channel_id,campaign_id,plan_step,original_snippet,proposed_snippet) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb) ON CONFLICT DO NOTHING",[plan.video_id,plan.channel_id,campaignId,number,JSON.stringify(current),JSON.stringify(snippet)]);
 if(step.type==="apply")await queue({...current,...plan.variants[step.step]},step.step);
 if(step.type==="review")await finish("needs_review",{...(plan.result||{}),reason:step.reason});
 if(step.type==="finish")await finish("finished");
 if(step.type==="decide"){
  const keep=step.result.winner===null?plan.original_snippet:{...current,...plan.variants[step.result.winner]};
  if(same(keep,current))await finish("finished",step.result);
  else{await client.query("UPDATE youtube_metadata_plans SET result=$2::jsonb WHERE campaign_id=$1",[campaignId,JSON.stringify(step.result)]);await queue(keep,FINAL_STEP);}
 }
 return step;
}
