import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const topic = new URL(request.url)
    .searchParams.get("topic")?.trim();

  if (!topic || topic.length > 200) {
    return NextResponse.json(
      { error: "Enter a valid topic." },
      { status: 400 }
    );
  }

  const query = encodeURIComponent(topic);

  const opportunities = [
    {
      platform: "Reddit",
      audience: "Niche communities",
      url: `https://www.reddit.com/search/?q=${query}`
    },
    {
      platform: "LinkedIn",
      audience: "Technology professionals",
      url: `https://www.linkedin.com/search/results/content/?keywords=${query}`
    },
    {
      platform: "Facebook",
      audience: "Interest-based groups",
      url: `https://www.facebook.com/search/groups/?q=${query}`
    },
    {
      platform: "DEV Community",
      audience: "Software developers",
      url: `https://dev.to/search?q=${query}`
    },
    {
      platform: "YouTube",
      audience: "Video content viewers",
      url: `https://www.youtube.com/results?search_query=${query}`
    },
    {
      platform: "Hacker News",
      audience: "Technology enthusiasts",
      url: `https://hn.algolia.com/?q=${query}`
    }
  ];

  try {
    const endpoint = new URL(
      "https://hn.algolia.com/api/v1/search"
    );

    endpoint.searchParams.set("query", topic);
    endpoint.searchParams.set("tags", "story");
    endpoint.searchParams.set("hitsPerPage", "50");
    const cutoff = Math.floor(Date.now() / 1000) - 90 * 86400;
    endpoint.searchParams.set("numericFilters", `created_at_i>${cutoff}`);

    const response = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error("Discovery unavailable");
    }

    const data = await response.json();

    const results = data.hits.map(
      (hit: {
        objectID: string;
        title: string;
        points: number;
        num_comments: number;
        created_at: string;
      }) => ({
        id: hit.objectID,
        title: hit.title,
        platform: "Hacker News",
        url: "https://news.ycombinator.com/item?id=" +
          encodeURIComponent(hit.objectID),
        points: hit.points ?? 0,
        comments: hit.num_comments ?? 0,
        date: hit.created_at
      })
    ).filter((hit: { title: string; date: string }) => hit.title && Date.parse(hit.date) >= cutoff * 1000)
      .sort((a: { comments: number; points: number }, b: { comments: number; points: number }) => (b.comments * 2 + b.points) - (a.comments * 2 + a.points))
      .slice(0, 15);

    return NextResponse.json({
      topic,
      results,
      opportunities
    });

  } catch {
    return NextResponse.json({
      topic,
      results: [],
      opportunities,
      warning: "Live discussions temporarily unavailable."
    });
  }
}