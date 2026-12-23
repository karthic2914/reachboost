import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return NextResponse.json({ error: "Invalid YouTube video ID." }, { status: 400 });
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return NextResponse.json({ error: "YouTube API key is not configured." }, { status: 503 });
  try {
    const endpoint = new URL("https://www.googleapis.com/youtube/v3/videos");
    endpoint.search = new URLSearchParams({ part: "snippet,statistics", id, key }).toString();
    const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("YouTube API unavailable");
    const data = await response.json();
    const item = data.items?.[0];
    if (!item) return NextResponse.json({ error: "Video not found or unavailable." }, { status: 404 });
    const count = (value: unknown) => typeof value === "string" && /^\d+$/.test(value) ? Number(value) : null;
    return NextResponse.json({ title: item.snippet.title, views: count(item.statistics.viewCount), likes: count(item.statistics.likeCount), comments: count(item.statistics.commentCount), checkedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: "Unable to retrieve YouTube statistics." }, { status: 502 });
  }
}
