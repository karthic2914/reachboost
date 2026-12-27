import { cleanReport } from "../../../../scripts/channel-engine.mjs";
import { NextRequest, NextResponse } from "next/server";
import { cookieName, validSession } from "../../../lib/workspace-session";
import { pool } from "../../../lib/db";

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });
async function handle(req: NextRequest, write: boolean) {
  if (!validSession(req.cookies.get(cookieName)?.value))
    return fail("Sign in to ReachBoost.", 401);
  const channel = req.nextUrl.searchParams.get("channel") || "";
  if (!/^UC[\w-]{22}$/.test(channel)) return fail("Invalid channel.", 400);
  try {
    if (write) {
      if (req.headers.get("sec-fetch-site") !== "same-origin")
        return fail("Forbidden", 403);
      const body = await req.json().catch(() => null);
      if (typeof body?.enabled !== "boolean")
        return fail("Choose start or pause.", 400);
      await pool.query(
        `UPDATE youtube_accounts SET engine_on=$2,engine_version=engine_version+1,
        engine_progress=NULL,engine_due=now(),engine_error=NULL WHERE channel_id=$1 AND engine_on<>$2`,
        [channel, body.enabled],
      );
    }
    const result = await pool.query(
      `SELECT engine_on AS enabled,engine_checked AS checked,engine_error AS warning,
      engine_due AS due,jsonb_array_length(engine_progress->'videos') AS scanned,engine_report AS report
      FROM youtube_accounts WHERE channel_id=$1`,
      [channel],
    );
    if (!result.rowCount) return fail("Connect this channel first.", 404);
    return NextResponse.json(
      { ...result.rows[0], report: cleanReport(result.rows[0].report) },
      {
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch {
    return fail("Channel engine unavailable. Check database migrations.", 503);
  }
}
export function GET(req: NextRequest) {
  return handle(req, false);
}
export function PATCH(req: NextRequest) {
  return handle(req, true);
}
