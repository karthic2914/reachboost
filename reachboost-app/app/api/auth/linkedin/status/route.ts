import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { pool } from "../../../../lib/db";

export async function GET(request: Request) {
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

  try {
    const result = await pool.query(`
      SELECT
        id,
        display_name,
        connected_at,
        token_expires_at,
        token_expires_at > NOW() AS active
      FROM linkedin_accounts
      ORDER BY updated_at DESC
    `);

    return NextResponse.json({
      connected: result.rows.some(row => row.active),
      accounts: result.rows
    }, {
      headers: { "Cache-Control": "no-store" }
    });

  } catch {
    return NextResponse.json(
      { error: "Connection status unavailable" },
      { status: 503 }
    );
  }
}
