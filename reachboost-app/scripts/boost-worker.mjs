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
    await client.query("INSERT INTO public_posts(campaign_id,title,is_published) VALUES($1,$2,true) ON CONFLICT(campaign_id) DO UPDATE SET is_published=true",[job.campaign_id,job.topic]);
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
        const keywords = Array.isArray(snippet.tags) ? snippet.tags.filter(t=>typeof t==="string").slice(0,30) : [];
        await client.query("UPDATE campaigns SET content_title=$2,content_description=$3,content_type='video',keywords=$4,analyzed_at=NOW() WHERE id=$1",[job.campaign_id,snippet.title||job.topic,snippet.description||"",keywords]);
        await client.query(`INSERT INTO content_intelligence(campaign_id,metadata,audience,analysis_status) VALUES($1,$2::jsonb,$3::jsonb,'metadata_ready') ON CONFLICT(campaign_id) DO UPDATE SET metadata=EXCLUDED.metadata,audience=EXCLUDED.audience,analysis_status=EXCLUDED.analysis_status,updated_at=NOW()`,[job.campaign_id,JSON.stringify({title:snippet.title,channel:snippet.channelTitle,keywords,source:"YouTube Data API"}),JSON.stringify({declaredAudience:job.target_audience||null,topic:job.topic,verifiedAudience:false})]);
      } catch { error = "YouTube measurement unavailable; will retry."; }
    }
    try {
      const search = new URL("https://hn.algolia.com/api/v1/search");
      search.search = new URLSearchParams({query:job.topic.slice(0,200),tags:"story",hitsPerPage:"30",numericFilters:"created_at_i>"+Math.floor(Date.now()/1000-90*86400)}).toString();
      const response = await fetch(search,{signal:AbortSignal.timeout(8000)});
      if (!response.ok) throw Error("Discovery unavailable");
      const hits = (await response.json()).hits || [];
      const terms = job.topic.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
      const opportunities = hits.filter(h=>h.title && /^\d+$/.test(h.objectID||"")).map(h=>{
        const title=h.title.toLowerCase();
        const relevance=terms.length?terms.filter(t=>title.includes(t)).length/terms.length:0;
        return {platform:"Hacker News",title:h.title,url:"https://news.ycombinator.com/item?id="+h.objectID,relevance,points:h.points||0,comments:h.num_comments||0,publicationAuthorized:false};
      }).filter(h=>h.relevance>=0.5).sort((a,b)=>b.relevance-a.relevance || (b.comments*2+b.points)-(a.comments*2+a.points)).slice(0,10);
      await client.query(`INSERT INTO content_intelligence(campaign_id,opportunities,analysis_status) VALUES($1,$2::jsonb,'discovery_ready') ON CONFLICT(campaign_id) DO UPDATE SET opportunities=EXCLUDED.opportunities,updated_at=NOW()`,[job.campaign_id,JSON.stringify(opportunities)]);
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
