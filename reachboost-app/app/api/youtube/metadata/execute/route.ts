import { NextResponse } from "next/server";
import { authorized } from "../../../../lib/api-auth";
import { pool } from "../../../../lib/db";
import { ownerToken, readOwnedVideo, sameSnippet, updateOwnedVideo } from "../../../../lib/youtube-owner";

/** When an edit had an unclear outcome, the video itself shows whether it went through. */
async function settleUncertain() {
  await pool.query("UPDATE youtube_metadata_actions SET status='uncertain' WHERE status='processing' AND COALESCE(attempted_at,created_at)<NOW()-interval '10 minutes'");
  const action = (await pool.query("SELECT * FROM youtube_metadata_actions WHERE status='uncertain' AND COALESCE(attempted_at,created_at)<NOW()-interval '2 minutes' ORDER BY id LIMIT 1")).rows[0];
  if (!action) return;
  try {
    const current = await readOwnedVideo(action.video_id, action.channel_id, await ownerToken(action.channel_id));
    const applied = current.title === action.proposed_snippet.title && current.description.trim() === action.proposed_snippet.description.trim();
    const [status, reason] = applied ? ["applied", null] : sameSnippet(current, action.original_snippet) ? ["cancelled", "YouTube did not save the change."] : ["stale", "The video was edited somewhere else."];
    await pool.query("UPDATE youtube_metadata_actions SET status=$2,last_error=$3,applied_snippet=$4::jsonb,applied_at=CASE WHEN $2='applied' THEN COALESCE(attempted_at,NOW()) END WHERE id=$1 AND status='uncertain'", [action.id, status, reason, applied ? JSON.stringify(current) : null]);
  } catch { /* Still unclear. Checked again on the next run. */ }
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await settleUncertain();
    // Changes from a title test also need that test to be running still.
    const action = (await pool.query(`WITH next AS (SELECT a.id FROM youtube_metadata_actions a WHERE a.status='approved'
      AND (a.plan_step IS NULL OR EXISTS(SELECT 1 FROM youtube_metadata_plans p WHERE p.campaign_id=a.campaign_id AND p.status='running'))
      ORDER BY a.id LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE youtube_metadata_actions a SET status='processing',attempted_at=NOW() FROM next WHERE a.id=next.id RETURNING a.*`)).rows[0];
    if (!action) return NextResponse.json({ status: "idle" });
    const save = (status: string, reason: string | null) => pool.query("UPDATE youtube_metadata_actions SET status=$2,last_error=$3 WHERE id=$1 AND status='processing'", [action.id, status, reason]);
    let attempted = false;
    try {
      const token = await ownerToken(action.channel_id);
      const current = await readOwnedVideo(action.video_id, action.channel_id, token);
      if (!sameSnippet(current, action.original_snippet)) {
        await save("stale", "The video was edited somewhere else.");
        return NextResponse.json({ status: "stale", actionId: action.id });
      }
      attempted = true;
      const applied = await updateOwnedVideo(action.video_id, token, action.proposed_snippet);
      await pool.query("UPDATE youtube_metadata_actions SET status='applied',applied_at=NOW(),applied_snippet=$2::jsonb,last_error=NULL WHERE id=$1", [action.id, JSON.stringify(applied)]);
      return NextResponse.json({ status: "applied", actionId: action.id });
    } catch {
      const status = attempted ? "uncertain" : "cancelled";
      await save(status, attempted ? "YouTube did not confirm the change." : "YouTube access failed. Reconnect the channel in Settings.");
      return NextResponse.json({ status, actionId: action.id }, { status: 502 });
    }
  } catch { return NextResponse.json({ error: "Execution unavailable" }, { status: 503 }); }
}
