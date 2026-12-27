import test from "node:test";
import assert from "node:assert/strict";
import {
  strategy,
  audienceQueries,
  rankResearch,
} from "./audience-strategy.mjs";
const title =
  "How to Build & Debug a Real App with AI: ChatGPT, v0, Claude, Copilot & Codex";
const now = Date.UTC(2026, 11, 27);
const post = {
  channel: "LinkedIn",
  published_at: new Date(now - 172800000).toISOString(),
  status: "published",
  tracking_enabled: true,
  referral_48h: "0",
};
test("AI app video gets tool-specific searches and distinct draft angles", () => {
  const q = audienceQueries(title);
  assert.ok(q.length <= 3 && q.some((t) => t.includes("copilot")));
  const a = strategy(title, [], now);
  assert.match(a.group, /Developers/);
  assert.equal(new Set(a.drafts).size, 3);
  assert.equal(a.requests, null);
  assert.equal(a.quiet, false);
});
test("wait a full 48h, distinguish unknowns and skip used copy", () => {
  const initial = strategy(title, [], now).drafts[0];
  assert.equal(strategy(title, [post], now - 1).measuring, true);
  for (const change of [
    { tracking_enabled: false },
    { status: "approved" },
    { referral_48h: null },
    { referral_48h: 2 },
  ]) {
    assert.equal(strategy(title, [{ ...post, ...change }], now).quiet, false);
  }
  const result = strategy(title, [{ ...post, commentary: initial }], now);
  assert.equal(result.quiet, true);
  assert.ok(!result.drafts.includes(initial));
  assert.equal(result.requests, 0);
});
test("rank fresh relevant questions above older ones, reject unrelated or unsafe links", () => {
  const item = (id, age) => ({
    title: "How to debug AI code with ChatGPT?",
    url: "https://stackoverflow.com/questions/" + id,
    date: new Date(now - age * 86400000).toISOString(),
  });
  const result = rankResearch(
    "Debug AI code with ChatGPT",
    [
      item(1, 70),
      item(2, 2),
      item(3, 100),
      { ...item(4, 0), title: "HTML syntax guide" },
      { ...item(5, 0), url: "https://example.org" },
    ],
    now,
  );
  assert.deepEqual(
    result.map((v) => v.url.split("/").pop()),
    ["2", "1"],
  );
});
