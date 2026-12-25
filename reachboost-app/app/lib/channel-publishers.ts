import "server-only";
import { pool } from "./db";
import { decryptToken } from "./linkedin-crypto";
import { publicHttps } from "./content-url";
import { NotPublishedError, refuse } from "./publish-error";

const BLUESKY = "https://bsky.social";
const json = { "Content-Type": "application/json" };

async function send(service: string, url: URL, init: RequestInit) {
  const response = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw refuse(service, response.status);
  return response.json();
}
async function blueskySession(identifier: string, password: string): Promise<{ did: string; handle: string; accessJwt: string }> {
  const session = await send("Bluesky", new URL("/xrpc/com.atproto.server.createSession", BLUESKY), { method: "POST", headers: json, body: JSON.stringify({ identifier, password }) });
  if (typeof session.did !== "string" || typeof session.accessJwt !== "string") throw new Error("Bluesky sign-in failed.");
  return session;
}

/** Signs in once to prove the credentials work, and returns the account's real name. */
export async function verifyChannel(channel: string, service: string, handle: string, secret: string): Promise<{ handle: string; service: string }> {
  if (channel === "Bluesky") return { handle: (await blueskySession(handle, secret)).handle, service: BLUESKY };
  const base = publicHttps(service);
  if (!base) throw new NotPublishedError("Enter your Mastodon server, such as https://mastodon.social.");
  const account = await send("Mastodon", new URL("/api/v1/accounts/verify_credentials", base.origin), { headers: { Authorization: "Bearer " + secret } });
  if (typeof account.username !== "string") throw new Error("Mastodon sign-in failed.");
  return { handle: account.username, service: base.origin };
}

export async function publishToChannel(accountId: string, actionId: string, link: string, title: string, commentary: string): Promise<{ postId: string }> {
  const account = (await pool.query("SELECT channel,handle,service_url,encrypted_secret FROM channel_accounts WHERE id=$1 AND disabled_at IS NULL", [accountId])).rows[0];
  if (!account) throw new NotPublishedError("This account is no longer connected.");
  let secret: string;
  try { secret = decryptToken(account.encrypted_secret); } catch { throw new NotPublishedError("Stored access could not be read. Reconnect the account."); }

  if (account.channel === "Mastodon") {
    const post = await send("Mastodon", new URL("/api/v1/statuses", account.service_url), { method: "POST", headers: { ...json, Authorization: "Bearer " + secret, "Idempotency-Key": "reachboost-" + actionId }, body: JSON.stringify({ status: commentary + "\n\n" + link, visibility: "public" }) });
    if (typeof post.id !== "string") throw new Error("Mastodon did not confirm the post.");
    return { postId: typeof post.url === "string" ? post.url : post.id };
  }
  let session;
  // Nothing has been posted yet, so a failed sign-in is always safe to retry.
  try { session = await blueskySession(account.handle, secret); } catch (e) { throw e instanceof NotPublishedError ? e : new NotPublishedError("Bluesky sign-in is unavailable. Try again later."); }
  const record = { $type: "app.bsky.feed.post", text: commentary, createdAt: new Date().toISOString(), embed: { $type: "app.bsky.embed.external", external: { uri: link, title, description: "" } } };
  const post = await send("Bluesky", new URL("/xrpc/com.atproto.repo.createRecord", BLUESKY), { method: "POST", headers: { ...json, Authorization: "Bearer " + session.accessJwt }, body: JSON.stringify({ repo: session.did, collection: "app.bsky.feed.post", record }) });
  if (typeof post.uri !== "string") throw new Error("Bluesky did not confirm the post.");
  return { postId: post.uri };
}
