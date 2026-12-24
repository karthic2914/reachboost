import { NextResponse } from "next/server";
import { pool } from "../../lib/db";

export async function GET() {
  try {
    const result = await pool.query(
      "SELECT * FROM campaigns ORDER BY created_at DESC"
    );

    return NextResponse.json(result.rows);
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve campaigns" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { platform, post_url, topic, target_audience } =
      await request.json();

    const domains: Record<string, string[]> = {
      LinkedIn: ["linkedin.com"],
      Facebook: ["facebook.com", "fb.watch"],
      YouTube: ["youtube.com", "youtu.be"]
    };

    if (
      typeof platform !== "string" ||
      !Object.hasOwn(domains, platform) ||
      typeof post_url !== "string" ||
      typeof topic !== "string" ||
      !topic.trim() ||
      topic.length > 300 ||
      post_url.length > 2048 ||
      (target_audience != null &&
        (typeof target_audience !== "string" ||
          target_audience.length > 500))
    ) {
      return NextResponse.json(
        { error: "Invalid campaign details" },
        { status: 400 }
      );
    }

    let url: URL;

    try {
      url = new URL(post_url);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL" },
        { status: 400 }
      );
    }

    const validDomain = domains[platform].some(
      domain =>
        url.hostname === domain ||
        url.hostname.endsWith("." + domain)
    );

    if (
      url.protocol !== "https:" ||
      !validDomain ||
      url.username ||
      url.password
    ) {
      return NextResponse.json(
        { error: "Invalid platform URL" },
        { status: 400 }
      );
    }

    const result = await pool.query(
      `INSERT INTO campaigns
       (platform, post_url, topic, target_audience)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [platform, url.href, topic.trim(), target_audience || null]
    );

    return NextResponse.json(result.rows[0], {
      status: 201
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to save campaign" },
      { status: 500 }
    );
  }
}