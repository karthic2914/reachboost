export type Video = { id: string; title: string; views: number | null; likes: number | null };
export type Page = { videos: Video[]; next: string };

export async function uploads(channel: string, token: string, key: string, request = fetch): Promise<Page> {
  async function read(resource: string, params: Record<string,string>) {
    const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
    url.search = new URLSearchParams({...params, key}).toString();
    const response = await request(url, {cache:"no-store", signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error("YouTube unavailable");
    return response.json();
  }
  const list = await read("playlistItems", {
    playlistId:"UU" + channel.slice(2), part:"contentDetails", maxResults:"50",
    ...(token ? {pageToken:token} : {})
  });
  const ids = new Set<string>();
  for (const item of list.items ?? []) {
    const id = item.contentDetails?.videoId;
    if (typeof id === "string" && /^[\w-]{11}$/.test(id)) ids.add(id);
  }
  const videos: Video[] = [];
  const total = (n: unknown) => typeof n === "string" && /^\d+$/.test(n) ? Number(n) : null;
  if (ids.size) {
    const details = await read("videos", {part:"snippet,status,statistics", id:[...ids].join(",")});
    for (const v of details.items ?? []) {
      if (!ids.delete(v.id) || v.snippet?.channelId !== channel || v.status?.privacyStatus !== "public" || !v.snippet.title) continue;
      videos.push({id:v.id, title:v.snippet.title, views:total(v.statistics?.viewCount), likes:total(v.statistics?.likeCount)});
    }
  }
  return {videos,next:list.nextPageToken || ""};
}

export function draft(video: Video, audience: string) {
  const intro = audience.trim() ? "For " + audience.trim() + " — " : "";
  return intro + video.title + "\nhttps://www.youtube.com/watch?v=" + video.id +
    "\n\nWhat would you like me to cover in more detail?";
}

export function dayFor(index: number, count: number, days: number) {
  return 1 + Math.floor(index * Math.max(days, count) / count);
}
