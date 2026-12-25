import {trackingBase} from "./distribution-cycle.mjs";
const HOUR=3600000;
const plural=(n,one,many=one+"s")=>`${Number(n).toLocaleString("en-GB")} ${Number(n)===1?one:many}`;
const signed=n=>(n>0?"+":n<0?"−":"")+Math.abs(n).toLocaleString("en-GB");

/** What is really working, judged from saved evidence. States: done, action (owner must do something), waiting (needs time or data). */
export async function readiness(client,{env=process.env,publisherSeen=0,now=Date.now()}={}){
 const one=async(sql,args=[])=>(await client.query(sql,args)).rows[0];
 const migrated=(await one("SELECT count(*)::int AS n FROM schema_migrations WHERE filename IN ('012_multichannel_acquisition.sql','013_metadata_optimization.sql','014_follow_channel.sql','015_published_date.sql')")).n===4;
 const checks=[{group:"Setup",label:"Database is up to date",state:migrated?"done":"action",detail:migrated?"All updates are applied.":"Run npm run db:migrate."}];
 if(!migrated)return checks;
 const add=(group,label,state,detail)=>checks.push({group,label,state,detail});
 const s=await one(`SELECT (SELECT max(updated_at) FROM boost_jobs WHERE state='monitoring') AS worker,(SELECT count(*)::int FROM boost_jobs WHERE state<>'paused') AS jobs,
  (SELECT count(*)::int FROM campaigns WHERE platform='YouTube') AS videos,(SELECT count(*)::int FROM youtube_accounts) AS channels,(SELECT count(*)::int FROM youtube_accounts WHERE follow) AS followed,
  (SELECT count(*)::int FROM linkedin_accounts WHERE token_expires_at>NOW())+(SELECT count(*)::int FROM channel_accounts WHERE disabled_at IS NULL) AS accounts,
  (SELECT count(*)::int FROM acquisition_policies WHERE revoked_at IS NULL AND expires_at>NOW()) AS plans,
  (SELECT count(*)::int FROM promotion_actions WHERE status='published' AND acquisition_policy) AS automatic,
  (SELECT count(*)::int FROM promotion_actions WHERE status='published' AND channel='Community') AS community,
  (SELECT count(*)::int FROM promotion_actions WHERE status IN ('failed','uncertain')) AS problems,
  (SELECT count(*)::int FROM promotion_referrals) AS clicks,
  (SELECT count(DISTINCT CASE WHEN channel='Community' THEN 'c'||lower(place_name) ELSE channel||COALESCE(channel_account_id,account_id) END)::int FROM promotion_actions WHERE status='published' AND tracking_enabled AND published_at<NOW()-interval '48 hours') AS measured,
  (SELECT count(*)::int FROM (SELECT campaign_id FROM promotion_actions WHERE status='published' AND acquisition_policy GROUP BY campaign_id HAVING count(*)>=3 AND min(published_at)<NOW()-interval '48 hours') x) AS switched,
  (SELECT status FROM youtube_metadata_plans ORDER BY (status='running') DESC,approved_at DESC LIMIT 1) AS title_test,
  (SELECT count(*)::int FROM campaigns c WHERE growth_state='goal_achieved' AND EXISTS(SELECT 1 FROM promotion_actions p WHERE p.campaign_id=c.id AND p.status='published' AND p.acquisition_policy)) AS cycles`);
 const analytics=(await one("SELECT ci.metadata->'youtubeAnalytics' AS a FROM content_intelligence ci JOIN campaigns c ON c.id=ci.campaign_id WHERE c.platform='YouTube' AND ci.metadata->'youtubeAnalytics' IS NOT NULL ORDER BY (ci.metadata->'youtubeAnalytics'->>'status' IN ('reported','partial')) DESC,ci.updated_at DESC LIMIT 1"))?.a;
 const base=trackingBase(env.REACHBOOST_PUBLIC_URL||(env.RAILWAY_PUBLIC_DOMAIN&&"https://"+env.RAILWAY_PUBLIC_DOMAIN));
 const oauth=!!(env.YOUTUBE_CLIENT_ID&&env.YOUTUBE_CLIENT_SECRET&&env.YOUTUBE_REDIRECT_URI);
 const publishing=now-publisherSeen<3*60000;
 add("Setup","Permanent public address",base?"done":"action",base?"Tracked links use "+base.host+".":"Deploy ReachBoost, then open it at its permanent address.");
 const age=s.worker?now-Date.parse(s.worker):Infinity;
 add("Setup","Background work is running",!s.jobs?"waiting":age<2*HOUR?"done":"action",!s.jobs?"Starts when you monitor your first campaign.":age<2*HOUR?"Last run "+Math.max(1,Math.round(age/60000))+" min ago.":s.worker?"Last run was more than 2 hours ago. Restart ReachBoost.":"No run has finished yet.");
 add("Setup","Publishing is on",publishing?"done":"action",publishing?"Approved posts and video edits are sent.":"Set REACHBOOST_PUBLISHING=on, or run npm run reachboost:publish.");

 add("YouTube","Google sign-in is configured",oauth?"done":"action",oauth?"Client ID, secret and redirect address are set.":"Add YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and YOUTUBE_REDIRECT_URI.");
 add("YouTube","Channel is connected",s.channels?"done":"action",s.channels?plural(s.channels,"channel")+" connected.":"Connect YouTube below.");
 add("YouTube","New videos are picked up",s.followed?"done":s.channels?"action":"waiting",s.followed?"Your latest and new public videos are added automatically.":s.channels?"Click Follow my channel in Smart Boost.":"Needs a connected channel.");
 const problems={reauthorization_required:"Google access has expired. Reconnect YouTube.",ownership_unverified:"The connected channel does not own the video.",configuration_required:"The background worker is missing the Google settings."};
 const reported=r=>r?.status==="reported",rows=analytics?.traffic?.rows||[],from=type=>rows.find(r=>r[0]===type)?.[1];
 const absent=!s.channels?["waiting","Needs a connected channel."]:!s.videos?["waiting","Add a YouTube video first."]:problems[analytics?.status]?["action",problems[analytics.status]]:!analytics||analytics.status==="authorization_required"?["waiting","You are connected. The numbers arrive after the next background run, within a few minutes."]:["action","YouTube refused the request. Check that YouTube Analytics API is enabled."];
 add("YouTube","Search and suggested traffic",...(!reported(analytics?.traffic)?absent:rows.length?["done",`Search: ${plural(from("YT_SEARCH")??0,"view")}. Suggested: ${plural(from("RELATED_VIDEO")??0,"view")}.`]:["waiting","Access works. YouTube shows no sources until the video has more views."]));
 add("YouTube","Watch time and retention",...(!reported(analytics?.retention)||!reported(analytics?.watch)?absent:analytics.retention.rows.length?["done","Watch time and the retention curve are collected."]:["waiting","Access works. YouTube shows no retention until the video has more views."]));
 add("YouTube","Title, description and tag tests",s.title_test==="running"||s.title_test==="finished"?"done":s.title_test==="needs_review"?"action":"waiting",{running:"A test is running.",finished:"A test has finished.",needs_review:"The last test needs your attention in Smart Boost.",stopped:"The last test was stopped."}[s.title_test]||"Approve a test in Smart Boost when you are ready.");

 add("Promotion","Accounts to post from",s.accounts?"done":"action",s.accounts?plural(s.accounts,"account")+" connected."+(s.accounts===1?" Connect a second one to compare places.":""):"Connect LinkedIn, Bluesky or Mastodon.");
 add("Promotion","Automatic posting",s.problems?"action":s.automatic?"done":s.plans?"waiting":"action",s.problems?plural(s.problems,"post needs","posts need")+" your decision in Smart Boost.":s.automatic?plural(s.automatic,"post")+" published.":s.plans?"A plan is approved. The first post goes out on the next run.":"Approve a plan in Smart Boost.");
 add("Promotion","Community sharing",s.community?"done":"waiting",s.community?plural(s.community,"community share")+" tracked.":"You post these yourself, using a tracked link.");
 add("Promotion","Clicks are measured",s.clicks?"done":"waiting",s.clicks?plural(s.clicks,"click")+" on tracked links.":"No clicks yet.");
 add("Promotion","Switching to what works",s.switched&&s.measured>1?"done":"waiting",s.switched&&s.measured>1?plural(s.measured,"place")+" compared, and later posts were chosen from the results.":"Needs results from at least two places, 48 hours after posting.");

 const growth=await one(`SELECT count(*)::int AS n,sum(l.views-f.views)::int AS views,sum(l.likes-f.likes)::int AS likes,sum(l.comments-f.comments)::int AS comments,min(f.recorded_at) AS since FROM campaigns c
  JOIN LATERAL (SELECT * FROM analytics WHERE campaign_id=c.id AND source='youtube' ORDER BY recorded_at,id LIMIT 1) f ON true
  JOIN LATERAL (SELECT * FROM analytics WHERE campaign_id=c.id AND source='youtube' ORDER BY recorded_at DESC,id DESC LIMIT 1) l ON true WHERE l.recorded_at>f.recorded_at`);
 // Subscribers belong to a channel, so several videos must not add the same people up more than once.
 const subs=(await one("SELECT max(l.subscribers-f.subscribers)::int AS n FROM campaigns c JOIN LATERAL (SELECT subscribers FROM analytics WHERE campaign_id=c.id AND source='youtube' AND subscribers IS NOT NULL ORDER BY recorded_at,id LIMIT 1) f ON true JOIN LATERAL (SELECT subscribers FROM analytics WHERE campaign_id=c.id AND source='youtube' AND subscribers IS NOT NULL ORDER BY recorded_at DESC,id DESC LIMIT 1) l ON true")).n;
 const grew=growth.n&&(growth.views>0||growth.likes>0||growth.comments>0||subs>0);
 add("Results","Growth since tracking began",grew?"done":"waiting",growth.n?`Views ${signed(growth.views??0)}, likes ${signed(growth.likes??0)}, comments ${signed(growth.comments??0)}, subscribers ${signed(subs??0)}. This does not show what caused it.`:"Needs at least two readings.");
 add("Results","Full cycle without help",s.cycles?"done":"waiting",s.cycles?plural(s.cycles,"campaign")+" reached the goal with automatic posts.":"Done when a campaign with automatic posts reaches its goal.");
 return checks;
}
