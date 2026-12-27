import test from "node:test";
import assert from "node:assert/strict";
import { rotation, research } from "./channel-outreach.mjs";
import { selectDistribution } from "./distribution-selector.mjs";
const now = Date.parse("2026-12-27T12:00:00Z"),
  day = 86400000;
test("rotate all 37 uploads and skip held campaigns", () => {
  let previous = [];
  const seen = new Set();
  for (let i = 0; i < 13; i++) {
    const rows = Array.from({ length: 38 }, (_, id) => ({
      id,
      priority: 1,
      hold: id === 37,
      published: "2025-01-01",
    }));
    const picks = rotation(rows, previous, now + i * day);
    assert.ok(picks.length <= 3);
    for (const p of picks) {
      assert.ok(!p.hold);
      if (i < 12) assert.ok(!seen.has(p.id));
      seen.add(p.id);
    }
    previous = rows;
  }
  assert.equal(seen.size, 37);
});
test("a quiet channel does not repeat picks the next day", () => {
  const rows = [{ id: "a" }];
  rotation(rows, [], now);
  assert.deepEqual(rotation([{ id: "a" }], rows, now + day), []);
});
test("a real topic match survives discovery and stays research only", async () => {
  const row = { title: "Azure pipelines deployment", topic: "private query" };
  let calls = 0;
  await research(
    [row],
    async (url) => {
      calls++;
      assert.ok(!String(url).includes("private"));
      return Response.json({
        items: [
          {
            title: "Azure pipelines deployment permissions",
            question_id: 20,
            creation_date: now / 1000,
          },
        ],
        hits: [],
      });
    },
    now,
  );
  assert.equal(calls, 3);
  assert.equal(row.research, "matched");
  assert.equal(row.discussion.url, "https://stackoverflow.com/questions/20");
  assert.equal(row.researchedAt, now);
});
test("outages are distinguishable from empty searches", async () => {
  const row = { title: "Azure pipelines" };
  await research([row], async () => new Response("", { status: 503 }), now);
  assert.equal(row.research, "unavailable");
});
const accounts = ["1", "2"].map((id) => ({ id, channel: "Bluesky" }));
const policy = {
  expires_at: "2027-01-01",
  destinations: accounts.map((a) => ({ channel: a.channel, accountId: a.id })),
  variants: [{ title: "demo", commentary: "New message" }],
};
const prior = {
  channel: "Bluesky",
  channel_account_id: "2",
  status: "published",
  tracking_enabled: true,
  referral_48h: 8,
  published_at: new Date(now - 3 * day).toISOString(),
  commentary: "Previous",
};
const choose = (history, extra = {}) =>
  selectDistribution({
    accounts,
    policy,
    history,
    now,
    trackingReady: true,
    platform: "YouTube",
    ...extra,
  }).selected;
test("past measured referrals only prioritize an eligible, explicitly approved account", () => {
  assert.equal(choose([prior]).accountId, "2");
  assert.equal(choose([{ ...prior, tracking_enabled: false }]).accountId, "1");
  assert.equal(
    choose([prior], {
      policy: { ...policy, destinations: policy.destinations.slice(0, 1) },
    }).accountId,
    "1",
  );
  assert.equal(choose([prior], { policy: null }), null);
  assert.equal(choose([prior], { trackingReady: false }), null);
});
test("pending posts, 48-hour account cooldown and duplicate messages block cross-campaign reuse", () => {
  for (const record of [
    { ...prior, status: "processing" },
    { ...prior, published_at: new Date(now - day).toISOString() },
    { ...prior, commentary: "  new MESSAGE " },
  ])
    assert.equal(choose([record], { accounts: [accounts[1]] }), null);
});

