export type Video = { id: string; title: string; views: number | null; likes: number | null };
export type Page = { videos: Video[]; next: string };

export {uploads} from "../../scripts/public-uploads.mjs";

export function draft(video: Video, audience: string) {
  const intro = audience.trim() ? "For " + audience.trim() + " — " : "";
  return intro + video.title + "\nhttps://www.youtube.com/watch?v=" + video.id +
    "\n\nWhat would you like me to cover in more detail?";
}

export function dayFor(index: number, count: number, days: number) {
  return 1 + Math.floor(index * Math.max(days, count) / count);
}
