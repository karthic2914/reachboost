export async function uploads(
  channel,
  token,
  key,
  request = fetch,
  detailed = false,
) {
  async function read(resource, params) {
    const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
    url.search = new URLSearchParams({ ...params, key }).toString();
    const response = await request(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Error("YouTube unavailable");
    const data = await response.json();
    if (!Array.isArray(data.items)) throw Error("Invalid YouTube response");
    return data;
  }
  const list = await read("playlistItems", {
    playlistId: "UU" + channel.slice(2),
    part: "contentDetails",
    maxResults: "50",
    ...(token ? { pageToken: token } : {}),
  });
  const ids = new Set();
  for (const item of list.items ?? []) {
    const id = item.contentDetails?.videoId;
    if (typeof id === "string" && /^[\w-]{11}$/.test(id)) ids.add(id);
  }
  const videos = [];
  const total = (n) =>
    typeof n === "string" && /^\d+$/.test(n) ? Number(n) : null;
  if (ids.size) {
    const details = await read("videos", {
      part: "snippet,status,statistics",
      id: [...ids].join(","),
    });
    for (const v of details.items ?? []) {
      if (
        !ids.delete(v.id) ||
        v.snippet?.channelId !== channel ||
        v.status?.privacyStatus !== "public" ||
        !v.snippet.title
      )
        continue;
      videos.push({
        id: v.id,
        title: v.snippet.title,
        views: total(v.statistics?.viewCount),
        likes: total(v.statistics?.likeCount),
        ...(detailed
          ? {
              comments: total(v.statistics?.commentCount),
              published: v.snippet.publishedAt || null,
              tags: (v.snippet.tags || []).slice(0, 12),
            }
          : {}),
      });
    }
  }
  return { videos, next: list.nextPageToken || "" };
}
