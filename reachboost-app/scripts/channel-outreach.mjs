import {
  bestDiscussion,
  discoverAudience,
  topicTerms,
} from "./growth-intelligence.mjs";

const DAY = 86400000;

// Break ties with recent growth. Give every eligible video a turn before recycling picks.
export function rotation(rows, previous, now) {
  const last = new Map(previous.map((v) => [v.id, v.lastPick || 0]));
  for (const row of rows) row.lastPick = last.get(row.id) || 0;
  const ready = rows
    .filter((v) => !v.hold)
    .sort(
      (a, b) =>
        a.lastPick - b.lastPick ||
        b.priority - a.priority ||
        (b.delta ?? 0) - (a.delta ?? 0),
    );
  const fresh = ready.filter((v) => now - v.lastPick >= 7 * DAY);
  const picks = fresh.slice(0, 3);
  const older = fresh.find((v) => now - Date.parse(v.published) >= 30 * DAY);
  if (older && !picks.includes(older)) picks[picks.length - 1] = older;
  for (const v of picks) v.lastPick = now;
  return picks;
}

// Only public title words leave the workspace. Never send viewer queries or credentials.
export async function research(picks, request, now) {
  for (const v of picks) {
    const terms = [...topicTerms(v.title)];
    if (terms.length < 2) {
      v.research = "insufficient";
      continue;
    }
    const phrase = terms.slice(0, 3).join(" ").slice(0, 120);
    const result = await discoverAudience(
      [phrase],
      [{ phrase: v.title }],
      request,
      now,
      v.title,
    );
    const match = bestDiscussion(v.title, result.opportunities);
    v.research = match
      ? "matched"
      : result.status === "ready"
        ? "empty"
        : result.status;
    if (match) {
      v.discussion = match;
      v.researchedAt = now;
    }
  }
}
