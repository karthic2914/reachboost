import pg from "pg";
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000,max:2});
async function tick() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`UPDATE campaigns c SET growth_state=CASE WHEN EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id) AND NOT EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id AND (g.baseline IS NULL OR g.latest IS NULL OR g.latest-g.baseline<g.target)) THEN 'goal_achieved' ELSE 'completed' END,growth_finished_at=NOW() WHERE growth_state='running' AND ((growth_ends_at IS NOT NULL AND growth_ends_at<=NOW()) OR (EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id) AND NOT EXISTS(SELECT 1 FROM campaign_goals g WHERE g.campaign_id=c.id AND (g.baseline IS NULL OR g.latest IS NULL OR g.latest-g.baseline<g.target))))`);
    const {rows} = await client.query(`SELECT j.id,j.campaign_id,c.platform,c.post_url,c.topic,c.target_audience FROM boost_jobs j JOIN campaigns c ON c.id=j.campaign_id WHERE j.state<>'paused' AND c.growth_state NOT IN ('goal_achieved','completed','paused','stopped') AND j.next_run<=NOW() ORDER BY j.next_run LIMIT 1 FOR UPDATE OF j SKIP LOCKED`);
    const job = rows[0];
    if (!job) { await client.query("COMMIT"); return; }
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
        // Sample public API search results, not personalized YouTube rankings.
        const prior = await client.query("SELECT metadata->'searchVisibility' AS sample FROM content_intelligence WHERE campaign_id=$1",[job.campaign_id]);
        let searchVisibility = prior.rows[0]?.sample || null;
        if (!searchVisibility || Date.now()-Date.parse(searchVisibility.checkedAt)>=86400000) {
          const queries=[...new Set([job.topic, ...keywords.filter(t=>t.trim().split(/\s+/).length>=2)].map(t=>t.trim().slice(0,100)).filter(Boolean))].slice(0,3);
          const samples=[];
          for(const query of queries) {
            try {
              const search=new URL("https://www.googleapis.com/youtube/v3/search");
              search.search=new URLSearchParams({part:"snippet",type:"video",order:"relevance",maxResults:"25",q:query,key:process.env.YOUTUBE_API_KEY}).toString();
              const sr=await fetch(search,{signal:AbortSignal.timeout(10000)});
              if(!sr.ok){samples.push({query,status:"unavailable",rank:null});if(sr.status===403||sr.status===429)break;continue;}
              const items=(await sr.json()).items||[];
              const index=items.findIndex(x=>x.id?.videoId===id);
              samples.push({query,status:"sampled",rank:index<0?null:index+1,resultsChecked:items.length,comparisonTitles:items.filter(x=>x.id?.videoId!==id).slice(0,3).map(x=>x.snippet?.title).filter(Boolean)});
            }catch{samples.push({query,status:"unavailable",rank:null});}
          }
          searchVisibility={checkedAt:new Date().toISOString(),source:"YouTube Data API search.list",scope:"Non-personalized relevance sample; null rank means not found or unavailable, see status",samples};
        }
        const sampled = searchVisibility?.samples?.filter(x=>x.status==="sampled") || [];
        const recommendations = [];
        if (!snippet.description?.trim()) recommendations.push({type:"description",reason:"Video description is empty",action:"Add an accurate summary of the video and its intended audience."});
        if (!keywords.length) recommendations.push({type:"keywords",reason:"No video tags returned",action:"Review relevant topic phrases before adding accurate metadata."});
        for (const sample of sampled) {
          if(sample.rank===null) recommendations.push({type:"search_review",query:sample.query,reason:"Video not found in sampled results",action:"Review whether the video genuinely answers this query and whether its title and description communicate that clearly."});
        }
        const strategy = {generatedAt:new Date().toISOString(),recommendations,distribution:{channel:"LinkedIn",mode:"exact_post_approval_required"},automaticMetadataEdits:false,automaticCommunityPosting:false};
        await client.query("UPDATE campaigns SET content_title=$2,content_description=$3,content_type='video',keywords=$4,analyzed_at=NOW() WHERE id=$1",[job.campaign_id,snippet.title||job.topic,snippet.description||"",keywords]);
        await client.query(`INSERT INTO content_intelligence(campaign_id,metadata,audience,analysis_status) VALUES($1,$2::jsonb,$3::jsonb,'metadata_ready') ON CONFLICT(campaign_id) DO UPDATE SET metadata=EXCLUDED.metadata,audience=EXCLUDED.audience,analysis_status=EXCLUDED.analysis_status,updated_at=NOW()`,[job.campaign_id,JSON.stringify({title:snippet.title,channel:snippet.channelTitle,keywords,searchVisibility,strategy,source:"YouTube Data API"}),JSON.stringify({declaredAudience:job.target_audience||null,topic:job.topic,verifiedAudience:false})]);
      } catch { error = "YouTube measurement unavailable; will retry."; }
    }
    try {
      const stop = new Set(["the","and","for","with","from","this","that","your","about","are","how","what","tools"]);
      const terms = [...new Set((job.topic.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]).filter(t=>!stop.has(t)))].slice(0,8);
      const query = terms.slice(0,3).join(" ") || job.topic.slice(0,100);
      const cutoff = Math.floor(Date.now()/1000)-90*86400;
      const hn = new URL("https://hn.algolia.com/api/v1/search");
      hn.search = new URLSearchParams({query,tags:"story",hitsPerPage:"40",numericFilters:"created_at_i>"+cutoff}).toString();
      const se = new URL("https://api.stackexchange.com/2.3/search/advanced");
      se.search = new URLSearchParams({site:"stackoverflow",q:query,fromdate:String(cutoff),sort:"relevance",pagesize:"30"}).toString();
      const get = async url => {const response=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error("Source unavailable");return response.json();};
      const sources = await Promise.allSettled([get(hn),get(se)]);
      if(sources.every(x=>x.status==="rejected"))throw Error("Discovery unavailable");
      const candidates=[];
      if(sources[0].status==="fulfilled")for(const h of sources[0].value.hits||[])if(h.title&&/^\d+$/.test(h.objectID||""))candidates.push({platform:"Hacker News",title:h.title,url:"https://news.ycombinator.com/item?id="+h.objectID,points:h.points||0,comments:h.num_comments||0,date:h.created_at});
      if(sources[1].status==="fulfilled")for(const h of sources[1].value.items||[])if(h.title&&Number.isSafeInteger(h.question_id))candidates.push({platform:"Stack Overflow",title:h.title,url:"https://stackoverflow.com/questions/"+h.question_id,points:h.score||0,comments:h.answer_count||0,date:new Date(h.creation_date*1000).toISOString(),tags:h.tags||[]});
      const opportunities=candidates.map(h=>{const words=new Set((h.title+" "+(h.tags||[]).join(" ")).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]);const matched=terms.filter(t=>words.has(t));return {...h,relevance:terms.length?matched.length/terms.length:0,matchedTerms:matched,publicationAuthorized:false,distributionMode:"research_only"};}).filter(h=>h.relevance>=0.5&&Date.parse(h.date)>=cutoff*1000).sort((a,b)=>b.relevance-a.relevance||Math.log1p(Math.max(0,b.points)+b.comments)-Math.log1p(Math.max(0,a.points)+a.comments)).slice(0,15);
      await client.query(`INSERT INTO content_intelligence(campaign_id,opportunities,analysis_status) VALUES($1,$2::jsonb,'discovery_ready') ON CONFLICT(campaign_id) DO UPDATE SET opportunities=EXCLUDED.opportunities,analysis_status=EXCLUDED.analysis_status,updated_at=NOW()`,[job.campaign_id,JSON.stringify(opportunities)]);
      if(sources.some(x=>x.status==="rejected"))error=[error,"Some discovery sources unavailable."].filter(Boolean).join(" ");
    } catch { error = [error,"Audience discovery unavailable; will retry."].filter(Boolean).join(" "); }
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
