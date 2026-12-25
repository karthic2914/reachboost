import { NextResponse } from "next/server";
import { authorized } from "../../lib/api-auth";
import { pool } from "../../lib/db";
import { publisherSeen } from "../../lib/publisher-heartbeat";
import { readiness } from "../../../scripts/readiness.mjs";

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Sign in to your workspace first." }, { status: 401 });
  try { return NextResponse.json({ checks: await readiness(pool, { publisherSeen: publisherSeen() }) }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return NextResponse.json({ error: "The database is not reachable." }, { status: 503 }); }
}
