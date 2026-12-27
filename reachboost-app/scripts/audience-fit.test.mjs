import test from "node:test";
import assert from "node:assert/strict";
import {
  bestDiscussion,
  relevance,
  discoverAudience,
} from "./growth-intelligence.mjs";
import { prioritize, cleanReport } from "./channel-engine.mjs";

const logo = "Our Old Logo Refused to Retire 😂 WebTechies Is Back! #Shorts";
const hosting =
  "The Essential Guide to Hosting in HostGator: Learn Basic HTML Syntax #hostgator #webhosting";
const oracle =
  "Oracle APEX running is encountered with error localhost refused to connect";
const outage = "1984 Hosting is down due to a security incident";
const thread = (title) => ({
  title,
  url: "https://stackoverflow.com/questions/42",
});

test("reject both production mismatches and weak related uploads", () => {
  assert.equal(relevance(logo, oracle), 0);
  assert.equal(relevance(hosting, outage), 0);
  assert.equal(relevance(hosting, "HostGator hosting outage"), 0);
  assert.equal(
    relevance(
      hosting,
      "Create Gmail Clone in simple and easy method by [Angular Html]",
    ),
    0,
  );
});
test("rank the strongest specific discussion regardless of input order", () => {
  const good = thread("HostGator hosting HTML syntax");
  assert.deepEqual(
    bestDiscussion(hosting, [
      thread(outage),
      thread("HTML syntax questions"),
      good,
    ]),
    good,
  );
  assert.equal(
    bestDiscussion(hosting, [{ ...good, url: "https://invalid.example" }]),
    null,
  );
});
test("old reports lose weak links and dependent drafts while counts remain intact", () => {
  const r = cleanReport({
    rows: [
      {
        title: hosting,
        views: 227,
        discussion: thread(outage),
        related: { title: "Angular HTML tutorial" },
        draft: "stale",
      },
    ],
  });
  assert.equal(r.rows[0].discussion, null);
  assert.equal(r.rows[0].related, null);
  assert.equal(r.rows[0].draft, null);
  assert.equal(r.rows[0].views, 227);
});
test("choose a currently growing source over a stale high-view source when relevance ties", () => {
  const videos = ["intro", "build", "deploy"].map((id, i) => ({
    id,
    title: "Azure pipelines " + id,
    views: [3, 5000, 25][i],
  }));
  const previous = videos.map((v) => ({
    ...v,
    views: v.id === "deploy" ? 10 : v.views,
  }));
  const row = prioritize(videos, previous).find((v) => v.id === "intro");
  assert.equal(row.related.id, "deploy");
});
test("a matching query alone cannot qualify an unrelated discovery result", async () => {
  const request = async () =>
    Response.json({
      hits: [
        {
          objectID: "123",
          title: oracle,
          created_at: new Date().toISOString(),
        },
      ],
      items: [],
    });
  const evidence = [{ phrase: "localhost refused" }];
  const result = await discoverAudience(
    ["localhost refused"],
    evidence,
    request,
    Date.now(),
    logo,
  );
  assert.equal(result.opportunities.length, 0);
});
