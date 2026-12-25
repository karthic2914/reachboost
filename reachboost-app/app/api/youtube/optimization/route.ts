import { NextResponse } from "next/server";
import { authorized, isId } from "../../../lib/api-auth";
import { pool } from "../../../lib/db";
import { ownerToken, readOwnedVideo, sameSnippet } from "../../../lib/youtube-owner";
import { loadMetadataPlan } from "../../../../scripts/metadata-cycle.mjs";
import { nextStep } from "../../../../scripts/metadata-optimizer.mjs";
import { videoSuggestions } from "../../../../scripts/video-suggestions.mjs";
import { publisherSeen } from "../../../lib/publisher-heartbeat";
import { words } from "../../../../scripts/growth-intelligence.mjs";

type Version = { title: string; description: string; tags: string[] };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function videoOf(campaignId: string) {
  const row = (await pool.query("SELECT post_url FROM campaigns WHERE id=$1 AND platform='YouTube'", [campaignId])).rows[0];
  if (!row) return null;
  const url = new URL(row.post_url), parts = url.pathname.split("/");
  const id = url.hostname === "youtu.be" ? parts[1] : url.searchParams.get("v") || parts[2];
  return /^[\w-]{11}$/.test(id || "") ? id! : null;
}
/** The connected channel that owns the video, with the video's current text. */
async function owned(videoId: string) {
  const channels = (await pool.query("SELECT channel_id FROM youtube_accounts ORDER BY connected_at DESC")).rows;
  if (!channels.length) return { status: "not_connected" as const };
  for (const { channel_id } of channels) {
    try { return { status: "ready" as const, channelId: channel_id as string, current: await readOwnedVideo(videoId, channel_id, await ownerToken(channel_id)) }; } catch { /* Try the next channel. */ }
  }
  return { status: "no_access" as const };
}
/** YouTube may tidy line endings, reorder tags or fill in a language after a change, so only the text itself is compared. */
const sameText = (a: Version, b: Version) => {
  const text = (v: Version) => JSON.stringify([v.title.trim(), v.description.replace(/\r\n/g, "\n").trim(), [...(v.tags ?? [])].map(t => t.toLowerCase()).sort()]);
  return text(a) === text(b);
};
const problem = (v: Version) => typeof v?.title !== "string" || !v.title.trim() || v.title.trim().length > 100 || /[<>]/.test(v.title) ? "Titles need 1 to 100 characters, without < or >."
  : typeof v.description !== "string" || Buffer.byteLength(v.description) > 5000 || /[<>]/.test(v.description) ? "The description is too long or contains < or >."
  : !Array.isArray(v.tags) || v.tags.some(t => typeof t !== "string" || !t.trim() || /[<>]/.test(t)) || v.tags.join(",").length > 450 ? "Tags can use up to 450 characters in total." : null;

export async function GET(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const id = new URL(request.url).searchParams.get("campaignId");
  if (!isId(id)) return fail("Unknown campaign.", 400);
  try {
    const videoId = await videoOf(id);
    if (!videoId) return fail("This campaign has no YouTube video.", 404);
    const [owner, loaded, stored, edits] = await Promise.all([owned(videoId), loadMetadataPlan(pool, id), pool.query("SELECT metadata->'youtubeAnalytics' AS analytics,metadata->'optimization'->'priorities' AS priorities FROM content_intelligence WHERE campaign_id=$1", [id]), pool.query(`SELECT a.status,a.last_error,a.original_snippet,a.proposed_snippet,a.applied_snippet,a.applied_at,
      (SELECT views FROM analytics WHERE campaign_id=$1 AND source='youtube' AND recorded_at<=a.applied_at ORDER BY recorded_at DESC LIMIT 1) AS views_then,
      (SELECT views FROM analytics WHERE campaign_id=$1 AND source='youtube' ORDER BY recorded_at DESC LIMIT 1) AS views_now
      FROM youtube_metadata_actions a WHERE a.campaign_id=$1 AND a.plan_step IS NULL ORDER BY a.id DESC LIMIT 1`, [id])]);
    const edit = edits.rows[0];
    const latest = (await pool.query("SELECT comments FROM analytics WHERE campaign_id=$1 AND source='youtube' ORDER BY recorded_at DESC LIMIT 1", [id])).rows[0];
    const analytics = stored.rows[0]?.analytics ?? null;
    const title = new Set<string>(words(owner.current?.title ?? ""));
    const missing = ((stored.rows[0]?.priorities ?? []) as { phrase: string }[]).map(p => p.phrase).filter(p => p.length <= 40 && !(words(p) as string[]).every(w => title.has(w))).slice(0, 5);
    const total = (type: string) => { const row = analytics?.traffic?.rows?.find((r: unknown[]) => r[0] === type); return row ? Number(row[1]) : null; };
    const days: number[][] = analytics?.watch?.rows ?? [];
    const views = days.reduce((n, r) => n + Number(r[1]), 0);
    const averagePercent = views ? Math.round(days.reduce((n, r) => n + Number(r[1]) * Number(r[4]), 0) / views) : null;
    return NextResponse.json({
      access: owner.status, current: owner.current ?? null, missing, publishing: Date.now() - publisherSeen() < 3 * 60000,
      suggestions: owner.current ? videoSuggestions(owner.current, { channelId: owner.channelId, searchTerms: ((analytics?.searchTerms ?? []) as [string, number][]).slice(0, 5).map(([term]) => term), averagePercent, comments: latest?.comments == null ? null : Number(latest.comments) }) : null,
      // Undo is offered only while the video still shows this exact change.
      edit: edit ? { status: edit.status, error: edit.last_error, appliedAt: edit.applied_at, title: edit.proposed_snippet.title, before: edit.original_snippet, gained: edit.views_then == null || edit.views_now == null ? null : Number(edit.views_now) - Number(edit.views_then), live: edit.status === "applied" && !!owner.current && sameText(owner.current, edit.applied_snippet ?? edit.proposed_snippet) } : null,
      searchTerms: ((analytics?.searchTerms ?? []) as [string, number][]).slice(0, 5).map(([term, views]) => ({ term, views: Number(views), inTitle: (words(term) as string[]).every(w => title.has(w)) })), suggestedBy: ((analytics?.suggestedBy ?? []) as { id: string; title: string; views: number }[]).slice(0, 5),
      analytics: analytics && { status: analytics.status, checkedAt: analytics.checkedAt, from: analytics.startDate, to: analytics.endDate, sources: (analytics.traffic?.rows ?? []).map((r: unknown[]) => ({ type: r[0], views: Number(r[1]) })).sort((a: { views: number }, b: { views: number }) => b.views - a.views).slice(0, 6), search: total("YT_SEARCH"), suggested: total("RELATED_VIDEO"), views, averageSeconds: views ? Math.round(days.reduce((n, r) => n + Number(r[1]) * Number(r[3]), 0) / views) : null, halfway: (() => { const row = (analytics.retention?.rows ?? []).find((r: number[]) => Number(r[0]) >= 0.5); return row ? Math.round(Number(row[1]) * 100) : null; })(), averagePercent },
      plan: loaded && { status: loaded.plan.status, days: loaded.plan.days, original: loaded.plan.original_snippet.title, titles: loaded.plan.variants.map((v: Version) => v.title), result: loaded.plan.result, next: loaded.plan.status === "running" ? nextStep(loaded) : null, changed: !!owner.current && !sameSnippet(owner.current, loaded.plan.original_snippet) },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch { return fail("Video details are unavailable. Run the database migration.", 503); }
}

export async function POST(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const body = await request.json().catch(() => null);
  const versions: Version[] = Array.isArray(body?.versions) ? body.versions : [];
  if (body?.approved !== true || !isId(body.campaignId) || ![7, 14, 28].includes(body.days) || versions.length < 1 || versions.length > 3) return fail("Approve one to three versions.", 400);
  const invalid = versions.map(problem).find(Boolean);
  if (invalid) return fail(invalid, 400);
  const clean = versions.map(v => ({ title: v.title.trim(), description: v.description, tags: v.tags.map(t => t.trim()) }));
  try {
    const videoId = await videoOf(body.campaignId);
    if (!videoId) return fail("This campaign has no YouTube video.", 404);
    const owner = await owned(videoId);
    if (owner.status !== "ready") return fail("Connect the channel that owns this video in Settings.", 409);
    if (!body.original || !sameSnippet(body.original, owner.current)) return fail("The video changed on YouTube since you opened this page. Refresh and check it again.", 409);
    const titles = [owner.current.title, ...clean.map(v => v.title)];
    if (new Set(titles.map(t => t.toLowerCase())).size !== titles.length) return fail("Each title must be different from the others and from the current one.", 400);
    const saved = await pool.query(`INSERT INTO youtube_metadata_plans(campaign_id,video_id,channel_id,original_snippet,variants,days) SELECT $1,$2,$3,$4::jsonb,$5::jsonb,$6
      WHERE NOT EXISTS(SELECT 1 FROM youtube_metadata_actions WHERE video_id=$2 AND status IN ('approved','processing','uncertain'))
      ON CONFLICT(campaign_id) DO UPDATE SET video_id=EXCLUDED.video_id,channel_id=EXCLUDED.channel_id,original_snippet=EXCLUDED.original_snippet,variants=EXCLUDED.variants,days=EXCLUDED.days,status='running',result=NULL,approved_at=NOW() WHERE youtube_metadata_plans.status<>'running' RETURNING campaign_id`,
      [body.campaignId, videoId, owner.channelId, JSON.stringify(owner.current), JSON.stringify(clean), body.days]);
    if (!saved.rowCount) return fail("A test or an edit is already in progress for this video.", 409);
    await pool.query("INSERT INTO boost_jobs(campaign_id) VALUES($1) ON CONFLICT(campaign_id) DO UPDATE SET state='queued',next_run=NOW(),updated_at=NOW()", [body.campaignId]);
    return NextResponse.json({ started: true }, { status: 201 });
  } catch { return fail("The test could not be started. Run the database migration.", 503); }
}

/** Queues one exact, approved change. The publishing worker checks the video again before applying it. */
export async function PUT(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const body = await request.json().catch(() => null), version = body?.version as Version;
  if (body?.approved !== true || !isId(body.campaignId) || !version) return fail("Approve the change first.", 400);
  const invalid = problem(version);
  if (invalid) return fail(invalid, 400);
  try {
    const videoId = await videoOf(body.campaignId);
    if (!videoId) return fail("This campaign has no YouTube video.", 404);
    const owner = await owned(videoId);
    if (owner.status !== "ready") return fail("Connect the channel that owns this video in Settings.", 409);
    if (!body.original || !sameSnippet(body.original, owner.current)) return fail("The video changed on YouTube since you opened this page. Refresh and check it again.", 409);
    const clean = { ...owner.current, title: version.title.trim(), description: version.description, tags: version.tags.map(t => t.trim()) };
    if (sameSnippet(clean, owner.current)) return fail("Nothing has changed yet.", 400);
    const saved = await pool.query(`INSERT INTO youtube_metadata_actions(video_id,channel_id,campaign_id,original_snippet,proposed_snippet) SELECT $1,$2,$3,$4::jsonb,$5::jsonb
      WHERE NOT EXISTS(SELECT 1 FROM youtube_metadata_plans WHERE campaign_id=$3 AND status='running') ON CONFLICT DO NOTHING`, [videoId, owner.channelId, body.campaignId, JSON.stringify(owner.current), JSON.stringify(clean)]);
    if (!saved.rowCount) return fail("A title test or another change is in progress for this video.", 409);
    return NextResponse.json({ queued: true }, { status: 201 });
  } catch { return fail("The change could not be saved. Try again.", 503); }
}

/** Stops the test. With restore=1 the original text is put back. */
export async function DELETE(request: Request) {
  if (!authorized(request)) return fail("Sign in to your workspace first.", 401);
  const params = new URL(request.url).searchParams, id = params.get("campaignId");
  if (!isId(id)) return fail("Unknown campaign.", 400);
  try {
    const plan = (await pool.query("UPDATE youtube_metadata_plans SET status=CASE WHEN status='running' THEN 'stopped' ELSE status END WHERE campaign_id=$1 RETURNING *", [id])).rows[0];
    if (!plan) return fail("There is no test for this video.", 404);
    await pool.query("UPDATE youtube_metadata_actions SET status='cancelled' WHERE campaign_id=$1 AND status='approved'", [id]);
    if (params.get("restore") !== "1") return NextResponse.json({ stopped: true });
    const current = await readOwnedVideo(plan.video_id, plan.channel_id, await ownerToken(plan.channel_id));
    if (!sameSnippet(current, plan.original_snippet)) {
      const queued = await pool.query("INSERT INTO youtube_metadata_actions(video_id,channel_id,campaign_id,original_snippet,proposed_snippet) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) ON CONFLICT DO NOTHING", [plan.video_id, plan.channel_id, id, JSON.stringify(current), JSON.stringify(plan.original_snippet)]);
      if (!queued.rowCount) return fail("Another change is still being confirmed. Try again in a few minutes.", 409);
    }
    return NextResponse.json({ stopped: true, restoring: true });
  } catch { return fail("The test could not be stopped, or YouTube access failed.", 503); }
}
