import { NextRequest, NextResponse } from "next/server";
import { cookieName, validSession } from "../../../lib/workspace-session";
import { pool } from "../../../lib/db";
import { uploads } from "../../../lib/organic";

export async function GET(request: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({error}, {status});
  if (!validSession(request.cookies.get(cookieName)?.value)) return fail("Sign in to ReachBoost first.",401);
  const channel = request.nextUrl.searchParams.get("channel") ?? "";
  const token = request.nextUrl.searchParams.get("page") ?? "";
  if (!/^UC[\w-]{22}$/.test(channel) || token.length > 1024) return fail("Invalid channel or page.",400);
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return fail("YouTube API key missing on the server.",503);
  try {
    const account = await pool.query("SELECT 1 FROM youtube_accounts WHERE channel_id=$1",[channel]);
    if (!account.rowCount) return fail("Connect this channel first.",403);
    return NextResponse.json(await uploads(channel,token,key),{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return fail("Could not load public videos. Try again later.",503);
  }
}
