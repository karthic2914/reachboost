import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const topic = new URL(request.url).searchParams.get("topic")?.trim();
  if (!topic || topic.length > 200) return NextResponse.json({ error: "Enter a topic of 1–200 characters." }, { status: 400 });
  try {
    const endpoint = new URL("https://hn.algolia.com/api/v1/search_by_date");
    endpoint.searchParams.set("query", topic);
    endpoint.searchParams.set("tags", "story");
    endpoint.searchParams.set("hitsPerPage", "15");
    const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Discovery unavailable");
    const data = await response.json();
    const results = data.hits.map((hit: { objectID: string; title: string; points: number; num_comments: number; created_at: string }) => ({
      id: hit.objectID, title: hit.title, url: "https://news.ycombinator.com/item?id=" + encodeURIComponent(hit.objectID),
      points: hit.points ?? 0, comments: hit.num_comments ?? 0, date: hit.created_at
    }));
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ error: "Discussion discovery is temporarily unavailable." }, { status: 502 });
  }
}
