// Adds a followed channel's newest public videos as monitored campaigns. Nothing is posted or edited.
export const LATEST=10;

export async function latestVideos(channelId,{key=process.env.YOUTUBE_API_KEY,fetcher=fetch}={}){
 const url=new URL("https://www.googleapis.com/youtube/v3/playlistItems");
 // Every channel has an uploads playlist with the same ID, starting with UU instead of UC.
 url.search=new URLSearchParams({part:"snippet,contentDetails,status",playlistId:"UU"+channelId.slice(2),maxResults:String(LATEST),key:key||""}).toString();
 const response=await fetcher(url,{signal:AbortSignal.timeout(10000)});
 if(response.status===404)return []; // A channel without uploads.
 if(!response.ok)throw new Error("YouTube refused the video list ("+response.status+").");
 return ((await response.json()).items||[]).filter(i=>i.status?.privacyStatus==="public"&&/^[\w-]{11}$/.test(i.contentDetails?.videoId||"")&&i.snippet?.title).map(i=>({id:i.contentDetails.videoId,title:i.snippet.title.slice(0,300),publishedAt:Number.isFinite(Date.parse(i.contentDetails.videoPublishedAt))?i.contentDetails.videoPublishedAt:null}));
}

/** Checks one followed channel at most once an hour. Returns how many videos were added, or null when none was due. */
export async function followChannel(client,options={}){
 await client.query("BEGIN");
 try{
  const channel=(await client.query("SELECT channel_id FROM youtube_accounts WHERE follow AND (followed_at IS NULL OR followed_at<NOW()-interval '1 hour') ORDER BY followed_at NULLS FIRST LIMIT 1 FOR UPDATE SKIP LOCKED")).rows[0];
  if(!channel){await client.query("COMMIT");return null;}
  let videos=[],error=null,added=0;
  try{videos=await latestVideos(channel.channel_id,options);}catch(e){error=e instanceof Error&&e.message.startsWith("YouTube")?e.message:"YouTube could not be reached.";}
  for(const video of videos.reverse()){
   const url="https://www.youtube.com/watch?v="+video.id;
   await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[url]);
   const row=(await client.query("INSERT INTO campaigns(platform,post_url,topic) SELECT 'YouTube',$1,$2 WHERE NOT EXISTS(SELECT 1 FROM campaigns WHERE platform='YouTube' AND position($3 IN post_url)>0) RETURNING id",[url,video.title,video.id])).rows[0];
   if(row)added++;
   if(video.publishedAt)await client.query("UPDATE campaigns SET published_at=$2 WHERE platform='YouTube' AND position($1 IN post_url)>0 AND published_at IS DISTINCT FROM $2::timestamptz",[video.id,video.publishedAt]);
   // Also starts measuring a video that was added by hand but never monitored.
   await client.query("INSERT INTO boost_jobs(campaign_id) SELECT id FROM campaigns WHERE platform='YouTube' AND position($1 IN post_url)>0 ORDER BY id LIMIT 1 ON CONFLICT DO NOTHING",[video.id]);
  }
  await client.query("UPDATE youtube_accounts SET followed_at=NOW(),follow_error=$2 WHERE channel_id=$1",[channel.channel_id,error]);
  await client.query("COMMIT");
  return added;
 }catch(e){await client.query("ROLLBACK");throw e;}
}
