import { rotation, research } from "./channel-outreach.mjs";
import { uploads } from "./public-uploads.mjs";
import {
  words,
  topicTerms,
  relevance,
  audienceFit, researchPlatform,
} from "./growth-intelligence.mjs";

function bestDiscussion(title,items){
 const match=(items||[]).filter(d=>researchPlatform(d?.url)&&audienceFit(title,d?.title)>0).sort((a,b)=>audienceFit(title,b.title)-audienceFit(title,a.title))[0];
 return match?{title:match.title,url:match.url}:null;
}

const DAY = 86400000;
const change = (now, before) =>
  Number.isFinite(now) && Number.isFinite(before) ? now - before : null;
const terms = (v) => topicTerms(v.title);
function suggestedTopic(v) {
  const title = terms(v);
  const tag = (v.tags || []).find(
    (t) =>
      topicTerms(t).size >= 2 &&
      [...topicTerms(t)].some((term) => title.has(term)),
  );
  return tag || [...title].slice(0, 5).join(" ") || v.title;
}

// Revalidate legacy reports on read without changing measurement baselines.
export function cleanReport(report) {
  if (!Array.isArray(report?.rows) || report.matchVersion === 2) return report;
  const rows = report.rows.map((v) => {
    const keep = v.related && relevance(v.title, v.related.title) > 0;
    const stale = v.related && !keep;
    return {
      ...v,
      discussion: bestDiscussion(v.title, [v.discussion]),
      topic: v.search ? v.topic : suggestedTopic(v),
      related: keep ? v.related : null,
      ...(stale
        ? {
            draft: null,
            action: "Review the audience before sharing.",
            reason: v.hold ? v.reason : "Review audience",
          }
        : {}),
    };
  });
  return { ...report, rows };
}

export function prioritize(
  videos,
  previous = [],
  evidence = [],
  now = Date.now(),
) {
  const old = new Map(previous.map((v) => [v.id, v]));
  const signals = new Map();
  for (const e of evidence) {
    const prior = signals.get(e.id);
    signals.set(e.id, {
      ...e,
      hold: e.hold || prior?.hold,
      clicks: (prior?.clicks || 0) + Number(e.clicks || 0),
      searches: e.searches || prior?.searches,
      place: e.place || prior?.place,
      discussions: e.discussions || prior?.discussions,
    });
  }
  const gain = (v) => change(v.views, old.get(v.id)?.views) ?? 0;
  const index = new Map();
  for (const v of videos) {
    for (const t of terms(v)) {
      if (!index.has(t)) index.set(t, []);
      index.get(t).push(v);
    }
  }
  return videos
    .map((v) => {
      const before = old.get(v.id),
        signal = signals.get(v.id);
      const searches = (Array.isArray(signal?.searches) ? signal.searches : [])
        .map((s) => s?.[0])
        .filter((s) => typeof s === "string");

      const actual = searches
        .map((s) => words(s).slice(0, 8).join(" "))
        .find(Boolean);
      const topic = actual || suggestedTopic(v);
      const discussion =
        bestDiscussion(v.title, signal?.discussions) ||
        (before?.researchedAt && now - before.researchedAt < 7 * DAY
          ? bestDiscussion(v.title, [before.discussion])
          : null);
      const matches = new Map();
      for (const t of terms(v)) {
        const group = index.get(t);
        if (group.length > Math.max(30, videos.length / 3)) continue;
        for (const other of group)
          if (other !== v) matches.set(other, (matches.get(other) || 0) + 1);
      }
      const related = [...matches]
        .filter(([, n]) => n >= 2)
        .map(([other]) => ({ other, score: relevance(v.title, other.title) }))
        .filter((m) => m.score > 0)
        .sort(
          (a, b) =>
            b.score - a.score ||
            gain(b.other) - gain(a.other) ||
            (b.other.views || 0) - (a.other.views || 0),
        )[0]?.other;
      const delta = change(v.views, before?.views);
      const age = now - Date.parse(v.published);
      const recent = age >= 0 && age < 7 * DAY;
      const rising = delta > 0;
      const hold = !!signal?.hold;
      const reason = hold
        ? "Campaign on hold, active, finished or recently shared"
        : recent
          ? "New release"
          : rising
            ? "Gaining views"
            : related
              ? "Related upload found"
              : delta === 0
                ? "Review discoverability"
                : "Review audience";
      // Relative order only. Reserve a slot for older uploads below.
      const priority = hold ? -1 : recent ? 4 : rising ? 3 : related ? 2 : 1;
      return {
        id: v.id,
        title: v.title,
        published: v.published,
        views: v.views,
        likes: v.likes,
        comments: v.comments,
        delta,
        likeChange: change(v.likes, before?.likes),
        commentChange: change(v.comments, before?.comments),
        priority,
        reason,
        hold,
        topic,
        search: !!actual,
        researchedAt: before?.researchedAt || null,
        discussion: discussion
          ? { title: discussion.title, url: discussion.url }
          : null,
        place: signal?.place || null,
        clicks: signal ? Number(signal.clicks) : null,
        related: related ? { id: related.id, title: related.title } : null,
        action: hold
          ? "Review the existing campaign before another share."
          : related
            ? "Consider linking to this video from the related upload’s description."
            : delta === 0
              ? "Check whether the title answers the viewer’s question before sharing again."
              : "Review the draft for an audience interested in this topic.",
        draft: hold
          ? null
          : v.title +
            "\n\n" +
            (related
              ? "How does this compare with “" + related.title + "”?"
              : "What would you like to see explained next?") +
            "\nhttps://www.youtube.com/watch?v=" +
            v.id,
      };
    })
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        (b.delta || 0) - (a.delta || 0) ||
        a.id.localeCompare(b.id),
    );
}

export function shortlist(rows, now) {
  return rotation(rows, [], now).map((v) => v.id);
}

// One API page per turn. A lease avoids holding a database lock over the network.
// Pausing, restarting or another lease invalidates in-flight results.
export async function scanChannel(
  db,
  { key = process.env.YOUTUBE_API_KEY, request = fetch, now = Date.now() } = {},
) {
  const row = (
    await db.query(`UPDATE youtube_accounts SET engine_version=engine_version+1,engine_due=now()+interval '5 minutes'
    WHERE channel_id=(SELECT channel_id FROM youtube_accounts WHERE engine_on AND engine_due<=now()
      ORDER BY engine_due LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING channel_id,engine_version,engine_progress,engine_report,engine_checked`)
  ).rows[0];
  if (!row) return;
  const save = (sql, ...values) =>
    db.query(
      "UPDATE youtube_accounts SET " +
        sql +
        " WHERE channel_id=$1 AND engine_version=$2 AND engine_on",
      [row.channel_id, row.engine_version, ...values],
    );
  try {
    if (!key) throw Error("Missing key");
    const progress = row.engine_progress || { tokens: [], videos: [] };
    const page = await uploads(
      row.channel_id,
      progress.tokens.at(-1) || "",
      key,
      request,
      true,
    );
    const videos = [
      ...new Map(
        [...progress.videos, ...page.videos].map((v) => [v.id, v]),
      ).values(),
    ];
    if (page.next) {
      if (progress.tokens.includes(page.next)) throw Error("Repeated page");
      return await save(
        "engine_progress=$3::jsonb,engine_due=now(),engine_error=NULL",
        JSON.stringify({ tokens: [...progress.tokens, page.next], videos }),
      );
    }
    const evidence = (
      await db.query(`SELECT substring(c.post_url from '(?:v=|youtu.be/|shorts/|live/|embed/)([a-zA-Z0-9_-]{11})') AS id,
      ci.metadata->'youtubeAnalytics'->'searchTerms' AS searches,
      ci.metadata->'acquisition'->'opportunities' AS discussions,
      ci.metadata->'distribution'->'selected'->>'channel' AS place,
      (c.growth_state IN ('paused','completed','goal_achieved','stopped') OR
      EXISTS(SELECT 1 FROM acquisition_policies a WHERE a.campaign_id=c.id AND a.revoked_at IS NULL AND a.expires_at>now()) OR
      EXISTS(SELECT 1 FROM promotion_actions p WHERE p.campaign_id=c.id AND
        (p.status IN ('approved','processing','uncertain') OR (p.status='published' AND p.published_at>now()-interval '7 days')))) AS hold,
      (SELECT count(*) FROM promotion_actions p JOIN promotion_referrals r ON r.action_id=p.id WHERE p.campaign_id=c.id) AS clicks
      FROM campaigns c LEFT JOIN content_intelligence ci ON ci.campaign_id=c.id WHERE c.platform='YouTube'`)
    ).rows;
    const rows = prioritize(
      videos,
      row.engine_report.rows || [],
      evidence,
      now,
    );
    let subscribers = null;
    try {
      const url = new URL("https://www.googleapis.com/youtube/v3/channels");
      url.search = new URLSearchParams({
        part: "statistics",
        id: row.channel_id,
        key,
      }).toString();
      const response = await request(url, {
        signal: AbortSignal.timeout(10000),
      });
      const channel = response.ok ? (await response.json()).items?.[0] : null;
      const stats = channel?.statistics;
      if (
        channel?.id === row.channel_id &&
        !stats?.hiddenSubscriberCount &&
        /^\d+$/.test(stats?.subscriberCount || "")
      )
        subscribers = Number(stats.subscriberCount);
    } catch {
      /* A missing channel total should not discard video measurements. */
    }
    const picks = rotation(rows, row.engine_report.rows || [], now);
    await research(picks, request, now);
    const report = {
      matchVersion: 2,
      subscribers,
      subscriberChange: change(subscribers, row.engine_report.subscribers),
      previous: row.engine_checked,
      rows,
      picks: picks.map((v) => v.id),
    };
    await save(
      "engine_report=$3::jsonb,engine_checked=now(),engine_due=now()+interval '1 day',engine_progress=NULL,engine_error=NULL",
      JSON.stringify(report),
    );
  } catch {
    await save(
      "engine_progress=NULL,engine_due=now()+interval '1 hour',engine_error=$3",
      key
        ? "Scan interrupted. Retrying in an hour."
        : "Missing YouTube API key.",
    );
  }
}

