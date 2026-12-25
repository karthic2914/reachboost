export const contentPlatforms = ["YouTube", "LinkedIn", "Facebook", "Website"] as const;
export type ContentPlatform = (typeof contentPlatforms)[number];
const domains: Record<Exclude<ContentPlatform, "Website">, string[]> = { YouTube: ["youtube.com", "youtu.be"], LinkedIn: ["linkedin.com"], Facebook: ["facebook.com", "fb.watch"] };

/** A normal public web address: HTTPS, no credentials or port, and a real domain name instead of an IP or local host. */
export function publicHttps(value: string): URL | null {
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase();
    if (value.length > 2048 || u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host) || /\.(local|localhost|internal|lan|home|arpa|test|invalid)$/.test(host)) return null;
    return u;
  } catch { return null; }
}
export function detectPlatform(value: string): ContentPlatform | "" {
  const u = publicHttps(value);
  if (!u) return "";
  for (const [platform, list] of Object.entries(domains)) if (list.some(d => u.hostname === d || u.hostname.endsWith("." + d))) return platform as ContentPlatform;
  return "Website";
}
/** The URL when it belongs to the stated platform, otherwise null. */
export function contentUrl(platform: unknown, value: unknown): URL | null {
  return typeof value === "string" && typeof platform === "string" && detectPlatform(value) === platform ? publicHttps(value) : null;
}
