import pg from "pg";
import {collectOwnerAnalytics} from "./youtube-owner-analytics.mjs";
import {acquisitionEffectiveness,chooseVariant} from "./acquisition-effectiveness.mjs";
import {selectDistribution} from "./distribution-selector.mjs";
import {planAcquisition} from "./acquisition-planner.mjs";
import {generatePromotion} from "./promotion-generator.mjs";
import {youtubeAudience} from "./youtube-audience.mjs";
import {optimizeStrategy} from "./strategy-optimizer.mjs";
import {keywordIntelligence,discoverAudience} from "./growth-intelligence.mjs";
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000,max:2});
async function tick() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`UPDATE campaigns c SET growth_state=CASE WHEN EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id) AND NOT EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id AND (g.baseline IS NULL OR g.latest IS NULL OR g.latest-g.baseline<g.target)) THEN 'goal_achieved' ELSE 'completed' END,growth_finished_at=NOW() WHERE growth_state='running' AND ((growth_ends_at IS NOT NULL AND growth_ends_at<=NOW()) OR (EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id) AND NOT EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id AND (g.baseline IS NULL OR g.latest IS NULL OR g.latest-g.baseline<g.target))))`);
    const {rows} = await client.query(`SELECT j.id,j.campaign_id,c.platform,c.post_url,c.topic,c.target_audience,c.growth_objectives FROM boost_jobs j JOIN campaigns c ON c.id=j.campaign_id WHERE j.state<>'paused' AND c.growth_state NOT IN ('goal_achieved','completed','paused','stopped') AND j.next_run<=NOW() ORDER BY j.next_run LIMIT 1 FOR UPDATE OF j SKIP LOCKED`);
    const job = rows[0];
    if (!job) { await client.query("COMMIT"); return; }
    const priorOptimization=(await client.query("SELECT metadata->'optimization' AS optimization FROM content_intelligence WHERE campaign_id=$1",[job.campaign_id])).rows[0]?.optimization;
    let intelligence=keywordIntelligence({topic:job.topic});
    // Monitoring alone never authorizes public directory publication.
    let error = job.platform === "YouTube" ? null : "Automatic measurement unavailable for this platform.";
    if (job.platform === "YouTube") {
      try {
        const u = new URL(job.post_url);
        const id = u.hostname==="youtu.be"?u.pathname.split("/")[1]:u.searchParams.get("v")||u.pathname.split("/")[2];
        if (!process.env.YOUTUBE_API_KEY || !/^[A-Za-z0-9_-]{11}$/.test(id||"")) throw new Error("Video configuration unavailable");
        const endpoint = new URL("https://www.googleapis.com/youtube/v3/videos");
        endpoint.search = new URLSearchParams({part:"snippet,statistics",id,key:process.env.YOUTUBE_API_KEY}).toString();
        const response = await fetch(endpoint,{signal:AbortSignal.timeout(10000)});
        if (!response.ok) throw new Error("YouTube statistics unavailable");
        const item = (await response.json()).items?.[0];
        const stats = item?.statistics;
        if (!stats || !/^\d+$/.test(stats.viewCount||"")) throw new Error("Video statistics unavailable");
        const snippet = item.snippet || {};
        let subscribers = null;
        try {
          const channel = new URL("https://www.googleapis.com/youtube/v3/channels");
          channel.search = new URLSearchParams({part:"statistics",id:snippet.channelId,key:process.env.YOUTUBE_API_KEY}).toString();
          const cr = await fetch(channel,{signal:AbortSignal.timeout(5000)});
          if(cr.ok) {
            const cs = (await cr.json()).items?.[0]?.statistics;
            if(cs && !cs.hiddenSubscriberCount && /^\d+$/.test(cs.subscriberCount||"")) subscribers=cs.subscriberCount;
          }
        } catch { /* Optional channel statistics. */ }
        await client.query("INSERT INTO analytics(campaign_id,views,likes,comments,subscribers,source) VALUES($1,$2,$3,$4,$5,'youtube')",[job.campaign_id,stats.viewCount,stats.likeCount??null,stats.commentCount??null,subscribers]);
        await client.query(`UPDATE campaign_goals g SET baseline=COALESCE(g.baseline,m.value),latest=m.value FROM (VALUES ('views',$2::bigint),('likes',$3::bigint),('comments',$4::bigint),('subscribers',$5::bigint)) AS m(metric,value) WHERE g.campaign_id=$1 AND g.metric=m.metric AND m.value IS NOT NULL`,[job.campaign_id,stats.viewCount,stats.likeCount??null,stats.commentCount??null,subscribers]);
        const keywords = Array.isArray(snippet.tags) ? snippet.tags.filter(t=>typeof t==="string").slice(0,30) : [];
        intelligence=keywordIntelligence({title:snippet.title,description:snippet.description,tags:keywords,topic:job.topic});
        // Sample public API search results, not personalized YouTube rankings.
        const prior = await client.query("SELECT metadata->'searchVisibility' AS sample,metadata->'youtubeAudience' AS audience,metadata->'youtubeAnalytics' AS owner_analytics FROM content_intelligence WHERE campaign_id=$1",[job.campaign_id]);
        let searchVisibility = prior.rows[0]?.sample || null;
        if (!searchVisibility || Date.now()-Date.parse(searchVisibility.checkedAt)>=86400000 || !searchVisibility.samples?.some(s=>Array.isArray(s.relatedVideos))) {
          const queries=(priorOptimization?.nextQueries||intelligence.queries).filter(q=>intelligence.ranked.some(k=>k.phrase===q)).slice(0,3);
          const samples=[];
          for(const query of queries) {
            try {
              const search=new URL("https://www.googleapis.com/youtube/v3/search");
              search.search=new URLSearchParams({part:"snippet",type:"video",order:"relevance",maxResults:"25",q:query,key:process.env.YOUTUBE_API_KEY}).toString();
              const sr=await fetch(search,{signal:AbortSignal.timeout(10000)});
              if(!sr.ok){samples.push({query,status:"unavailable",rank:null});if(sr.status===403||sr.status===429)break;continue;}
              const items=(await sr.json()).items||[];
              const index=items.findIndex(x=>x.id?.videoId===id);
              samples.push({query,status:"sampled",rank:index<0?null:index+1,resultsChecked:items.length,relatedVideos:items.filter(x=>x.id?.videoId!==id).slice(0,10).map(x=>({id:x.id?.videoId,title:x.snippet?.title})),comparisonTitles:items.filter(x=>x.id?.videoId!==id).slice(0,3).map(x=>x.snippet?.title).filter(Boolean)});
            }catch{samples.push({query,status:"unavailable",rank:null});}
          }
          searchVisibility={checkedAt:new Date().toISOString(),source:"YouTube Data API search.list",scope:"Non-personalized relevance sample; null rank means not found or unavailable, see status",samples};
        }
        let platformAudience=prior.rows[0]?.audience||null;
        if(!platformAudience||Date.now()-Date.parse(platformAudience.checkedAt)>=86400000){platformAudience=await youtubeAudience({videoId:id,visibility:searchVisibility,keywords:intelligence.ranked,key:process.env.YOUTUBE_API_KEY});}
        let youtubeAnalytics=prior.rows[0]?.owner_analytics||null;
        if(!youtubeAnalytics||!Number.isFinite(Date.parse(youtubeAnalytics.checkedAt))||Date.now()-Date.parse(youtubeAnalytics.checkedAt)>=86400000){youtubeAnalytics=await collectOwnerAnalytics({client,channelId:snippet.channelId,videoId:id});}
        const sampled = searchVisibility?.samples?.filter(x=>x.status==="sampled") || [];
        const recommendations = [];
        if (!snippet.description?.trim()) recommendations.push({type:"description",reason:"Video description is empty",action:"Add an accurate summary of the video and its intended audience."});
        if (!keywords.length) recommendations.push({type:"keywords",reason:"No video tags returned",action:"Review relevant topic phrases before adding accurate metadata."});
        for (const sample of sampled) {
          if(sample.rank===null) recommendations.push({type:"search_review",query:sample.query,reason:"Video not found in sampled results",action:"Review whether the video genuinely answers this query and whether its title and description communicate that clearly."});
        }
        const strategy = {generatedAt:new Date().toISOString(),recommendations,distribution:{channel:"LinkedIn",mode:"exact_post_approval_required"},automaticMetadataEdits:false,automaticCommunityPosting:false};
        await client.query("UPDATE campaigns SET content_title=$2,content_description=$3,content_type='video',keywords=$4,analyzed_at=NOW() WHERE id=$1",[job.campaign_id,snippet.title||job.topic,snippet.description||"",keywords]);
        await client.query(`INSERT INTO content_intelligence(campaign_id,metadata,audience,analysis_status) VALUES($1,$2::jsonb,$3::jsonb,'metadata_ready') ON CONFLICT(campaign_id) DO UPDATE SET metadata=content_intelligence.metadata||EXCLUDED.metadata,audience=content_intelligence.audience||EXCLUDED.audience,analysis_status=content_intelligence.analysis_status,updated_at=NOW()`,[job.campaign_id,JSON.stringify({title:snippet.title,channel:snippet.channelTitle,keywords,keywordIntelligence:intelligence,searchVisibility,youtubeAudience:platformAudience,youtubeAnalytics,strategy,source:"YouTube Data API"}),JSON.stringify({declaredAudience:job.target_audience||null,topic:job.topic,verifiedAudience:false})]);
      } catch { error = "YouTube measurement unavailable; will retry."; }
    }
    try {
      const previous=await client.query("SELECT audience,metadata FROM content_intelligence WHERE campaign_id=$1",[job.campaign_id]);
      const old=previous.rows[0]?.audience?.discovery;
      if(job.platform!=="YouTube"&&previous.rows[0]?.metadata?.keywordIntelligence)intelligence=keywordIntelligence({topic:job.topic});
      if(!old||!Number.isFinite(Date.parse(old.checkedAt))||Date.now()-Date.parse(old.checkedAt)>=21600000||old.status==="unavailable"){
        const discovery=await discoverAudience((priorOptimization?.nextQueries||intelligence.queries).filter(q=>intelligence.ranked.some(k=>k.phrase===q)),intelligence.ranked);
        const {opportunities,...summary}=discovery;
        await client.query(`INSERT INTO content_intelligence(campaign_id,metadata,audience,opportunities,analysis_status) VALUES($1,$2::jsonb,$3::jsonb,$4::jsonb,$5) ON CONFLICT(campaign_id) DO UPDATE SET metadata=content_intelligence.metadata||EXCLUDED.metadata,audience=content_intelligence.audience||EXCLUDED.audience,opportunities=CASE WHEN $5='discovery_unavailable' THEN content_intelligence.opportunities ELSE EXCLUDED.opportunities END,analysis_status=EXCLUDED.analysis_status,updated_at=NOW()`,[job.campaign_id,JSON.stringify({keywordIntelligence:intelligence}),JSON.stringify({discovery:summary,declaredAudience:job.target_audience||null,verifiedAudience:false}),JSON.stringify(opportunities),"discovery_"+discovery.status]);
        if(discovery.status!=="ready")error=[error,"Audience discovery "+discovery.status].filter(Boolean).join(" ");
      }
    } catch { error = [error,"Audience discovery unavailable; will retry."].filter(Boolean).join(" "); }
    const evidence=(await client.query("SELECT metadata,opportunities,audience FROM content_intelligence WHERE campaign_id=$1",[job.campaign_id])).rows[0];
    if(evidence){
      const history=(await client.query("SELECT recorded_at,views,likes,comments,subscribers FROM analytics WHERE campaign_id=$1 AND source='youtube' ORDER BY recorded_at DESC LIMIT 168",[job.campaign_id])).rows;
      const promotions=(await client.query("SELECT p.status,p.published_at,p.tracking_enabled,p.commentary,(SELECT count(*) FROM promotion_referrals r WHERE r.action_id=p.id) AS referral_requests FROM promotion_actions p WHERE p.campaign_id=$1",[job.campaign_id])).rows;
      const optimization=optimizeStrategy({intelligence,visibility:evidence.metadata?.searchVisibility,opportunities:[...(evidence.audience?.discovery?.status==="unavailable"?[]:evidence.opportunities||[]),...(evidence.metadata?.youtubeAudience?.competitors||[]),...(evidence.metadata?.youtubeAudience?.questions||[]).map(q=>({title:q.question,tags:q.matchedTerms}))],history,promotions,objectives:Array.isArray(job.growth_objectives)?job.growth_objectives:[],previous:priorOptimization});
      await client.query("UPDATE content_intelligence SET metadata=metadata||$2::jsonb,updated_at=NOW() WHERE campaign_id=$1",[job.campaign_id,JSON.stringify({optimization,acquisition:(()=>{const plan=planAcquisition({topic:job.topic,title:evidence.metadata?.title,opportunities:evidence.audience?.discovery?.status==="unavailable"?[]:evidence.opportunities||[],promotions,optimization});return {...plan,draft:generatePromotion({title:evidence.metadata?.title,topic:job.topic,plan,previous:promotions})};})()})]);
    }
    // Only exact messages explicitly preapproved in an active policy may be scheduled.
    let trackingReady=false;
    try{const u=new URL(process.env.REACHBOOST_PUBLIC_URL||"");trackingReady=u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.hostname!=="localhost"&&!u.hostname.endsWith(".app.github.dev");}catch{}
    const accounts=(await client.query("SELECT id,token_expires_at FROM linkedin_accounts")).rows;
    const policy=(await client.query("SELECT account_id,expires_at,revoked_at,variants FROM acquisition_policies WHERE campaign_id=$1",[job.campaign_id])).rows[0];
    const outcomes=(await client.query(`SELECT p.id,p.channel,p.commentary,p.account_id,p.status,p.published_at,p.tracking_enabled,(SELECT count(*) FROM promotion_referrals r WHERE r.action_id=p.id AND r.clicked_at>=p.published_at AND r.clicked_at<p.published_at+interval '48 hours') AS referral_48h FROM promotion_actions p WHERE p.campaign_id=$1`,[job.campaign_id])).rows;
    const distribution=selectDistribution({accounts,policy,promotions:outcomes,platform:job.platform,trackingReady});
    await client.query("UPDATE content_intelligence SET metadata=metadata||$2::jsonb WHERE campaign_id=$1",[job.campaign_id,JSON.stringify({distribution})]);
    const effectiveness=acquisitionEffectiveness(outcomes);
    const nextExperiment=chooseVariant(policy?.variants||[],outcomes,effectiveness);
    await client.query("UPDATE content_intelligence SET metadata=metadata||$2::jsonb WHERE campaign_id=$1",[job.campaign_id,JSON.stringify({effectiveness,nextExperiment})]);
    if(distribution.selected&&nextExperiment){
      await client.query(`INSERT INTO promotion_actions(campaign_id,account_id,title,commentary,status,approved_at,tracking_enabled,acquisition_policy)
      SELECT p.campaign_id,p.account_id,v.message->>'title',v.message->>'commentary','approved',p.approved_at,true,true
      FROM acquisition_policies p JOIN linkedin_accounts a ON a.id=p.account_id
      CROSS JOIN LATERAL jsonb_array_elements(p.variants) WITH ORDINALITY v(message,position)
      WHERE p.campaign_id=$1 AND p.account_id=$2 AND v.message->>'commentary'=$3 AND p.revoked_at IS NULL AND p.expires_at>NOW() AND a.token_expires_at>NOW()
      AND (SELECT count(*) FROM promotion_actions x WHERE x.campaign_id=p.campaign_id)<3
      AND NOT EXISTS(SELECT 1 FROM promotion_actions x WHERE x.campaign_id=p.campaign_id AND (x.status IN ('approved','processing','uncertain') OR (x.status='published' AND x.published_at>NOW()-interval '48 hours') OR x.commentary=v.message->>'commentary'))
      ORDER BY v.position LIMIT 1 ON CONFLICT DO NOTHING`,[job.campaign_id,distribution.selected.accountId,nextExperiment.variant.commentary]);
    }
    await client.query("UPDATE boost_jobs SET state='monitoring',next_run=NOW()+interval '1 hour',last_error=$2,updated_at=NOW() WHERE id=$1",[job.id,error]);
    await client.query("COMMIT");
  } catch { await client.query("ROLLBACK"); throw new Error("Worker transaction failed"); } finally {client.release();}
}
let stopping=false;
process.on("SIGTERM",()=>{stopping=true;});
process.on("SIGINT",()=>{stopping=true;});
while (!stopping) {
  try { await tick(); } catch { console.error("Boost worker: database or processing unavailable; retrying."); }
  if (!stopping) await new Promise(resolve=>setTimeout(resolve,15000));
}
await pool.end();
