import {
  topicTerms,
  audienceFit,
  researchPlatform,
} from "./growth-intelligence.mjs";
import { WINDOW } from "./acquisition-effectiveness.mjs";

// Inferred interests only. Never use a viewer's private search text in a post.
export function audienceFor(title) {
  const t = String(title || "")
    .trim()
    .slice(0, 150);
  const terms = [...topicTerms(t)].slice(0, 4).join(" ") || "this topic";
  const coding =
    /\b(app|code|debug\w*|coding|programming|developer\w*)\b/i.test(t);
  if (coding && /\b(ai|chatgpt|codex|copilot|claude)\b/i.test(t))
    return {
      group: "Developers trying AI coding assistants",
      hooks: [
        "Where do AI coding assistants help most when building an app?",
        "What would you check before trusting code from an AI assistant?",
        "Which AI tool would you reach for when you get stuck on a bug?",
      ],
    };
  if (/\b(html|css|bootstrap|angular|javascript|react|frontend)\b/i.test(t))
    return {
      group: "Developers learning front-end skills",
      hooks: [
        "Building a web page and looking for a practical example?",
        "Learning front-end development by following along?",
        "Which step would you try on your own first?",
      ],
    };
  if (/\b(seo|rankings?|search tracking)\b/i.test(t))
    return {
      group: "Site owners tracking search visibility",
      hooks: [
        "How do you check where your site appears in search?",
        "Trying to make sense of changes in search rankings?",
        "Which search metric matters most for your site?",
      ],
    };
  if (/\b(logos?|branding)\b/i.test(t))
    return {
      group: "Creators interested in branding",
      hooks: [
        "When is it time to change a logo?",
        "What makes a brand memorable to you?",
        "Would you keep your original logo or start fresh?",
      ],
    };
  return {
    group: "Viewers interested in " + terms,
    hooks: [
      "Looking for a video on " + terms + "?",
      "Exploring " + terms + " for the first time?",
      "What would you like to understand better about " + terms + "?",
    ],
  };
}

// Prefer specific tools and skills over generic opening words. Keep within the existing query cap.
export function audienceQueries(title,attempt=0) {
  // Prefer the actual tools named in the title, never inject unrelated brands.
  if (/\b(ai|chatgpt|codex|copilot|claude|cursor|gemini)\b/i.test(title) &&
      /\b(app|code|coding|debug\w*|programming|developer\w*)\b/i.test(title)) {
    const terms=topicTerms(title);
    const tools=["copilot","claude","chatgpt","codex","cursor","gemini","v0"].filter(t=>terms.has(t));
    const primary= /\bdebug\w*\b/i.test(title) ? "ai coding debugging" : "ai coding";
    const offset=tools.length?Math.max(0,attempt)%tools.length:0;
    const rotated=[...tools.slice(offset),...tools.slice(0,offset)];
    return [...new Set([primary,...rotated.slice(0,2).map(t=>t+" coding"),"ai coding"])].slice(0,3);
  }
  const all = [...topicTerms(title)];
  const specific = all.filter(
    (t) =>
      ![
        "build",
        "real",
        "app",
        "tools",
        "coding",
        "development",
        "video",
        "ai",
      ].includes(t),
  );
  const queries = [];
  if (all.length > 3 && specific.length >= 2)
    queries.push(specific.slice(0, 2), specific.slice(-2));
  queries.push(all.slice(0, 3));
  return [...new Set(queries.map((a) => a.join(" ").slice(0, 120)))].filter(
    (q) => q.length > 0,
  );
}

export function rankResearch(title, items, now = Date.now()) {
  const seen = new Set();
  return (Array.isArray(items) ? items : [])
    .flatMap((item) => {
      const platform = researchPlatform(item?.url);
      const fit = audienceFit(title, item?.title);
      const match = platform && fit ? {title:item.title,url:item.url} : null;
      const age = now - Date.parse(item?.date);
      if (
        !match ||
        seen.has(match.url) ||
        !Number.isFinite(age) ||
        age < 0 ||
        age > 90 * 86400000
      )
        return [];
      seen.add(match.url);
      const intent = /\?|\b(how|why|debug|fix|help)\b/i.test(match.title)
        ? "problem_solving"
        : /\b(compare|vs|alternative)\b/i.test(match.title)
          ? "comparison"
          : "topic_interest";
      const words = topicTerms(title);
      const matched = [...topicTerms(match.title)].filter((w) => words.has(w));
      const score = Math.round(
        75 * fit +
          15 * (1 - age / (90 * 86400000)) +
          (intent === "topic_interest" ? 0 : 10),
      );
      return [
        {
          ...match,
          platform,
          matched,
          score,
          intent,
        },
      ];
    })
    .sort((a, b) => b.score - a.score);
}

export function strategy(title, actions, now = Date.now()) {
  const { group, hooks } = audienceFor(title);
  const latest = actions
    .filter(
      (a) =>
        a.status === "published" &&
        a.tracking_enabled === true &&
        Number.isFinite(Date.parse(a.published_at)),
    )
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))[0];
  const end = latest ? Date.parse(latest.published_at) + WINDOW : null;
  const measuring = end != null && end > now;
  const requests =
    !latest || latest.referral_48h == null ? null : Number(latest.referral_48h);
  const quiet = !measuring && requests === 0;
  const used = new Set(
    actions
      .filter((a) => a.status !== "cancelled")
      .map((a) => a.commentary?.trim().toLowerCase()),
  );
  const drafts = hooks
    .map((h, i) => h + "\n\n" + title.slice(0, 150) + ["\nWatch the video if this is a problem you are working on.","\nWatch and share your own approach if you find it useful.","\nWatch the video; subscribe if you want more on this topic."][i])
    .filter((m) => !used.has(m.toLowerCase()));
  if (quiet && drafts.length > 1) drafts.push(drafts.shift());
  return {
    group,
    drafts,
    quiet,
    requests,
    measuring,
    channel: latest?.channel || null,
    until: end ? new Date(end).toISOString() : null,
  };
}

