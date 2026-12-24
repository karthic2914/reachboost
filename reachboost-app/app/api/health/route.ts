import { NextResponse } from "next/server";
import { pool } from "../../lib/db";

//export const runtime = "nodejs";

export async function GET() {
  try {
    await pool.query("SELECT 1");

    return NextResponse.json({
      status: "healthy",
      application: "ReachBoost",
      database: "connected"
    });
  } catch {
    return NextResponse.json(
      {
        status: "unhealthy",
        database: "disconnected"
      },
      { status: 503 }
    );
  }
}
