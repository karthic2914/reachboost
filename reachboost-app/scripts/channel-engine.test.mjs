import test from "node:test";
import assert from "node:assert/strict";
import { prioritize, shortlist, scanChannel } from "./channel-engine.mjs";
const now = Date.parse("2026-12-27");
const sample = {
  id: "a",
  title: "Azure pipelines deployment",
  views: 12,
  likes: null,
  published: "2026-10-01",
};
test("first readings, missing likes and changes stay distinct", () => {
  const [first] = prioritize([sample]);
  assert.equal(first.delta, null);
  const [second] = prioritize(
    [sample],
    [{ ...sample, views: 10, likes: 5 }],
    [{ id: "a", searches: [["azure devops troubleshooting", 4]], clicks: "3" }],
    now,
  );
  assert.equal(second.delta, 2);
  assert.equal(second.likeChange, null);
  assert.equal(second.topic, "azure devops troubleshooting");
  assert.equal(second.clicks, 3);
});
test("hold wins across duplicate records and prevents a draft or pick", () => {
  const rows = prioritize(
    [sample],
    [],
    [
      { id: "a", hold: true },
      { id: "a", hold: false },
    ],
    now,
  );
  assert.equal(rows[0].draft, null);
  assert.deepEqual(shortlist(rows, now), []);
});
test("related uploads require shared terms, reserve space for older work", () => {
  const rows = prioritize(
    [
      sample,
      ...["Azure pipelines builds", "Power BI", "Learn French"].map(
        (title, i) => ({
          ...sample,
          title,
          id: String(i),
          published: "2026-12-26",
        }),
      ),
    ],
    [],
    [],
    now,
  );
  assert.equal(rows.find((v) => v.id === "a").related.id, "0");
  assert.equal(rows.find((v) => v.id === "1").related, null);
  assert.ok(shortlist(rows, now).includes("a"));
  assert.equal(shortlist(rows, now).length, 3);
});
test("repeating page tokens stop the scan without overwriting a complete report", async () => {
  const writes = [];
  const db = {
    query: async (sql, params) => {
      if (params) writes.push(sql);
      return {
        rows: [
          {
            channel_id: "UCx",
            engine_version: 1,
            engine_progress: { tokens: ["x"], videos: [] },
          },
        ],
      };
    },
  };
  await scanChannel(db, {
    key: "k",
    request: async () => Response.json({ items: [], nextPageToken: "x" }),
  });
  assert.equal(writes.length, 1);
  assert.match(writes[0], /engine_error=\$3/);
  assert.doesNotMatch(writes[0], /engine_report=/);
});
