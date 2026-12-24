import pg from "pg";
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000,max:2});
async function tick() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const {rows} = await client.query(`SELECT j.id,j.campaign_id,c.platform,c.post_url,c.topic FROM boost_jobs j JOIN campaigns c ON c.id=j.campaign_id WHERE j.state<>'paused' AND j.next_run<=NOW() ORDER BY j.next_run LIMIT 1 FOR UPDATE OF j SKIP LOCKED`);
    const job = rows[0];
    if (!job) { await client.query("COMMIT"); return; }
    await client.query("INSERT INTO public_posts(campaign_id,title,is_published) VALUES($1,$2,true) ON CONFLICT(campaign_id) DO UPDATE SET is_published=true",[job.campaign_id,job.topic]);
    let error = null;
    if (job.platform === "YouTube") {
      try {
        const u = new URL(job.post_url);
        const id = u.hostname==="youtu.be"?u.pathname.split("/")[1]:u.searchParams.get("v")||u.pathname.split("/")[2];
        if (!process.env.YOUTUBE_API_KEY || !/^[A-Za-z0-9_-]{11}$/.test(id||"")) throw new Error("Video configuration unavailable");
        const endpoint = new URL("https://www.googleapis.com/youtube/v3/videos");
        endpoint.search = new URLSearchParams({part:"statistics",id,key:process.env.YOUTUBE_API_KEY}).toString();
        const response = await fetch(endpoint,{signal:AbortSignal.timeout(10000)});
        if (!response.ok) throw new Error("YouTube statistics unavailable");
        const stats = (await response.json()).items?.[0]?.statistics;
        if (!stats || !/^\d+$/.test(stats.viewCount||"")) throw new Error("Video statistics unavailable");
        await client.query("INSERT INTO analytics(campaign_id,views,likes,comments,source) VALUES($1,$2,$3,$4,'youtube')",[job.campaign_id,stats.viewCount,stats.likeCount??null,stats.commentCount??null]);
      } catch { error = "YouTube measurement unavailable; will retry."; }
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
