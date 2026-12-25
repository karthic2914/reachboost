import "server-only";
import { pool } from "./db";
import { decryptToken } from "./linkedin-crypto";
import { NotPublishedError, refuse } from "./publish-error";

export async function publishLinkedIn(
  accountId: string,
  url: string,
  title: string,
  commentary: string
) {
  const target = new URL(url);

  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password
  ) {
    throw new NotPublishedError("Invalid content URL");
  }

  const result = await pool.query(`
    SELECT linkedin_sub, encrypted_access_token
    FROM linkedin_accounts
    WHERE id = $1
    AND token_expires_at > NOW()
  `, [accountId]);

  const account = result.rows[0];

  if (!account) {
    throw new NotPublishedError("LinkedIn access has expired. Reconnect the account.");
  }

  const token = decryptToken(
    account.encrypted_access_token
  );

  const payload = {
    author: `urn:li:person:${account.linkedin_sub}`,
    lifecycleState: "PUBLISHED",
    specificContent: {
      "com.linkedin.ugc.ShareContent": {
        shareCommentary: {
          text: commentary
        },
        shareMediaCategory: "ARTICLE",
        media: [{
          status: "READY",
          originalUrl: target.href,
          title: {
            text: title
          }
        }]
      }
    },
    visibility: {
      "com.linkedin.ugc.MemberNetworkVisibility":
        "PUBLIC"
    }
  };

  const response = await fetch(
    "https://api.linkedin.com/v2/ugcPosts",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Restli-Protocol-Version": "2.0.0"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    }
  );

  if (response.status !== 201) {
    throw refuse("LinkedIn", response.status);
  }

  return {
    status: "published",
    postId: response.headers.get("x-restli-id")
  };
}
