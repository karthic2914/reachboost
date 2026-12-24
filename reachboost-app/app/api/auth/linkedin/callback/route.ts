import { NextRequest, NextResponse } from "next/server";
import { pool } from "../../../../lib/db";
import { encryptToken } from "../../../../lib/linkedin-crypto";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const savedState = request.cookies.get(
    "linkedin_oauth_state"
  )?.value;

  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;

  if (!redirectUri) {
    return NextResponse.json(
      { error: "Configuration missing" }, { status: 500 }
    );
  }

  function finish(status: string) {
    const url = new URL("/dashboard", redirectUri!);
    url.searchParams.set("linkedin", status);

    const response = NextResponse.redirect(url);

    response.cookies.set("linkedin_oauth_state", "", {
      path: "/api/auth/linkedin",
      maxAge: 0,
      httpOnly: true,
      secure: true,
      sameSite: "lax"
    });

    return response;
  }

  if (!code || !state || !savedState ||
      state !== savedState || params.has("error")) {
    return finish("authorization_failed");
  }

  try {
    const tokenResponse = await fetch(
      "https://www.linkedin.com/oauth/v2/accessToken",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
          client_id: process.env.LINKEDIN_CLIENT_ID!,
          client_secret: process.env.LINKEDIN_CLIENT_SECRET!
        }),
        signal: AbortSignal.timeout(15000)
      }
    );

    if (!tokenResponse.ok) {
      return finish("token_failed");
    }

    const token = await tokenResponse.json();

    if (typeof token.access_token !== "string" ||
        typeof token.expires_in !== "number" ||
        token.expires_in <= 0) {
      return finish("token_failed");
    }

    const profileResponse = await fetch(
      "https://api.linkedin.com/v2/userinfo",
      {
        headers: {
          Authorization: `Bearer ${token.access_token}`
        },
        signal: AbortSignal.timeout(15000)
      }
    );

    if (!profileResponse.ok) {
      return finish("profile_failed");
    }

    const profile = await profileResponse.json();

    if (typeof profile.sub !== "string" || !profile.sub) {
      return finish("profile_failed");
    }

    const encrypted = encryptToken(token.access_token);

    const expiry = new Date(
      Date.now() + token.expires_in * 1000
    );

    await pool.query(`
      INSERT INTO linkedin_accounts (
        linkedin_sub,
        display_name,
        encrypted_access_token,
        token_expires_at,
        scopes
      )
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (linkedin_sub)
      DO UPDATE SET
        display_name = EXCLUDED.display_name,
        encrypted_access_token =
          EXCLUDED.encrypted_access_token,
        token_expires_at = EXCLUDED.token_expires_at,
        scopes = EXCLUDED.scopes,
        updated_at = NOW()
    `, [
      profile.sub,
      profile.name || "LinkedIn Member",
      encrypted,
      expiry,
      token.scope || null
    ]);

    return finish("connected");

  } catch {
    return finish("connection_failed");
  }
}
