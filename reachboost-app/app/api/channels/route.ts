import { NextResponse } from "next/server";
import { pool } from "../../lib/db";
import { authorized, isId } from "../../lib/api-auth";
import { encryptToken } from "../../lib/linkedin-crypto";
import { verifyChannel } from "../../lib/channel-publishers";
import { NotPublishedError } from "../../lib/publish-error";

const denied = () => NextResponse.json({ error: "Sign in to your workspace first." }, { status: 401 });

export async function GET(request: Request) {
  if (!authorized(request)) return denied();
  try {
    const accounts = (await pool.query("SELECT id,channel,handle,service_url,connected_at FROM channel_accounts WHERE disabled_at IS NULL ORDER BY channel,handle")).rows;
    const youtube = (await pool.query("SELECT channel_id,channel_title,follow,followed_at,follow_error FROM youtube_accounts ORDER BY channel_title")).rows;
    return NextResponse.json({ accounts, youtube }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Connections are unavailable. Run the database migration." }, { status: 503 }); }
}
export async function POST(request: Request) {
  if (!authorized(request)) return denied();
  const body = await request.json().catch(() => null);
  const text = (value: unknown, max: number) => typeof value === "string" && value.trim().length <= max ? value.trim() : "";
  const channel = body?.channel, secret = text(body?.secret, 500), service = text(body?.service, 200), handle = text(body?.handle, 200).replace(/^@/, "");
  if (!["Bluesky", "Mastodon"].includes(channel) || !secret || (channel === "Bluesky" ? !handle : !service)) return NextResponse.json({ error: "Fill in all the fields." }, { status: 400 });
  // A main password would give full account access; app passwords can be revoked on their own.
  if (channel === "Bluesky" && !/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i.test(secret)) return NextResponse.json({ error: "Use an app password from Bluesky settings, not your main password." }, { status: 400 });
  let account;
  try { account = await verifyChannel(channel, service, handle, secret); }
  catch (e) { return NextResponse.json({ error: e instanceof NotPublishedError ? e.message.replace("Reconnect the account.", "Check the details and try again.") : channel + " could not be reached. Try again." }, { status: 400 }); }
  try {
    const row = (await pool.query(`INSERT INTO channel_accounts(channel,handle,service_url,encrypted_secret) VALUES($1,$2,$3,$4)
      ON CONFLICT(channel,service_url,handle) DO UPDATE SET encrypted_secret=EXCLUDED.encrypted_secret,connected_at=NOW(),disabled_at=NULL RETURNING id,channel,handle,service_url`, [channel, account.handle, account.service, encryptToken(secret)])).rows[0];
    return NextResponse.json(row, { status: 201 });
  } catch { return NextResponse.json({ error: "The account could not be saved. Check the encryption key and the database migration." }, { status: 503 }); }
}
/** Follows a connected YouTube channel, or stops following it. */
export async function PATCH(request: Request) {
  if (!authorized(request)) return denied();
  const body = await request.json().catch(() => null);
  if (typeof body?.channelId !== "string" || typeof body.follow !== "boolean") return NextResponse.json({ error: "Unknown channel." }, { status: 400 });
  try {
    const result = await pool.query("UPDATE youtube_accounts SET follow=$2,followed_at=NULL,follow_error=NULL WHERE channel_id=$1", [body.channelId, body.follow]);
    return result.rowCount ? NextResponse.json({ follow: body.follow }) : NextResponse.json({ error: "Connect this channel first." }, { status: 404 });
  } catch { return NextResponse.json({ error: "This could not be saved. Run the database migration." }, { status: 503 }); }
}
/** Forgets the stored access and stops queued posts. Past results are kept. */
export async function DELETE(request: Request) {
  if (!authorized(request)) return denied();
  const id = new URL(request.url).searchParams.get("id");
  if (!isId(id)) return NextResponse.json({ error: "Unknown account." }, { status: 400 });
  try {
    await pool.query(`WITH off AS (UPDATE channel_accounts SET disabled_at=NOW(),encrypted_secret='' WHERE id=$1 RETURNING id)
      UPDATE promotion_actions SET status='cancelled' WHERE channel_account_id IN (SELECT id FROM off) AND status='approved'`, [id]);
    return NextResponse.json({ disconnected: true });
  } catch { return NextResponse.json({ error: "The account could not be disconnected." }, { status: 503 }); }
}
