import { NextResponse } from "next/server";
import { randomBytes, timingSafeEqual } from "node:crypto";

export async function POST(request: Request) {
  const admin = process.env.REACHBOOST_ADMIN_TOKEN;
  const actual = Buffer.from(
    request.headers.get("authorization") || ""
  );
  const expected = Buffer.from("Bearer " + admin);

  if (!admin || actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)) {
    return NextResponse.json(
      { error: "Unauthorized" }, { status: 401 }
    );
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    return NextResponse.json(
      { error: "LinkedIn configuration missing" },
      { status: 500 }
    );
  }

  const state = randomBytes(32).toString("hex");

  const url = new URL(
    "https://www.linkedin.com/oauth/v2/authorization"
  );

  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set(
    "scope", "openid profile w_member_social"
  );

  const response = NextResponse.json({
    authorizationUrl: url.toString()
  });

  response.cookies.set("linkedin_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/api/auth/linkedin"
  });

  return response;
}
