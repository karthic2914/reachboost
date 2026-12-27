"use client";
import { audienceFor } from "../../scripts/audience-strategy.mjs";
import { useCallback, useEffect, useRef, useState } from "react";

type Metric = number | null;
type Row = {
  id: string;
  title: string;
  views: Metric;
  likes: Metric;
  comments: Metric;
  delta: Metric;
  likeChange: Metric;
  commentChange: Metric;
  topic: string;
  search: boolean;
  reason: string;
  action: string;
  hold?: boolean;
  draft: string | null;
  related: { id: string; title: string } | null;
  clicks: Metric;
  research?: string;
  place?: string;
  discussion?: { title: string; url: string };
};
type State = {
  enabled: boolean;
  checked: string | null;
  due: string;
  scanned: Metric;
  warning: string | null;
  report: {
    subscribers: Metric;
    subscriberChange: Metric;
    rows?: Row[];
    picks?: string[];
    previous?: string;
  };
};
const metric = (total: Metric, change: Metric) =>
  (total?.toLocaleString() ?? "—") +
  (change == null ? "" : " (" + (change > 0 ? "+" : "") + change + ")");
const watch = (id: string) => "https://www.youtube.com/watch?v=" + id;
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export default function ChannelEngine({
  channel,
  name,
  trackedTitles,
  review,
  disabled,
}: {
  channel: string;
  name: string;
  trackedTitles: ReadonlyMap<string, string>;
  review: (id: string) => void;
  disabled: boolean;
}) {
  const [state, setState] = useState<State>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(3);
  const seq = useRef(0);
  const load = useCallback(
    async (enabled?: boolean) => {
      const id = ++seq.current;
      if (enabled !== undefined) setSaving(true);
      try {
        const res = await fetch(
          "/api/youtube/engine?channel=" + encodeURIComponent(channel),
          enabled === undefined
            ? { cache: "no-store" }
            : {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ enabled }),
              },
        );
        const data = await res.json();
        if (!res.ok) throw Error(data.error);
        if (seq.current === id) {
          setState(data);
          setError("");
        }
      } catch (e) {
        if (seq.current === id)
          setError(
            e instanceof Error ? e.message : "Could not load the channel.",
          );
      } finally {
        if (enabled !== undefined) setSaving(false);
      }
    },
    [channel],
  );
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  const scanning =
    state?.enabled &&
    (!state.checked ||
      state.scanned != null ||
      Date.parse(state.due) <= Date.now());
  useEffect(() => {
    if (!state?.enabled || saving) return;
    const timer = setInterval(() => void load(), scanning ? 15000 : 300000);
    return () => clearInterval(timer);
  }, [state?.enabled, scanning, saving, load]);
  const rows = state?.report.rows || [];
  const picks = state?.report.picks || [];
  const ordered = [
    ...picks
      .map((id) => rows.find((v) => v.id === id))
      .filter((v): v is Row => !!v),
    ...rows.filter((v) => !picks.includes(v.id)),
  ];
  const query = normalize(filter);
  const terms = query.split(" ");
  const includesTerms = (text: string) => {
    const value = normalize(text);
    return terms.every((term) => value.includes(term));
  };
  const matches = query
    ? ordered.filter((v) =>
        includesTerms([v.title, v.topic, trackedTitles.get(v.id)].join(" ")),
      )
    : ordered;
  const uploadIds = new Set(rows.map((v) => v.id));
  const otherTracked =
    query && !matches.length
      ? Array.from(trackedTitles).filter(
          ([id, title]) => !uploadIds.has(id) && includesTerms(title),
        )
      : [];
  return (
    <section
      className="border rounded-3 p-3 my-3 bg-light"
      aria-label={"Channel Smart Boost for " + name}
    >
      <div className="d-flex gap-2 align-items-center flex-wrap">
        <strong>Channel Smart Boost · {name}</strong>
        {state && (
          <button
            type="button"
            className={
              "ms-auto btn btn-sm " +
              (state.enabled ? "btn-outline-secondary" : "btn-primary")
            }
            disabled={saving}
            onClick={() => void load(!state.enabled)}
          >
            {state.enabled ? "Pause analysis" : "Start daily analysis"}
          </button>
        )}
      </div>
      <p className="small text-secondary my-2">
        Reviews every public upload daily. Up to three picks are researched on
        Hacker News and Stack Overflow. Review opens a campaign without
        publishing. No ads, automatic edits or new publishing permissions.
        Pausing leaves existing approved campaigns unchanged.
      </p>
      {error && (
        <div role="alert">
          {error}{" "}
          <button
            type="button"
            className="btn btn-link"
            onClick={() => void load()}
          >
            Retry
          </button>
        </div>
      )}
      {state?.enabled && (
        <p role="status">
          {state.warning ||
            (scanning
              ? "Scanning public uploads… " + (state.scanned ?? 0) + " found"
              : "Next scan due " + new Date(state.due).toLocaleString())}
        </p>
      )}
      {state?.checked && (
        <>
          <div className="border-top pt-2">
            <strong>{rows.length} public uploads</strong> ·{" "}
            {new Date(state.checked).toLocaleString()}
            <div>
              Channel subscribers ·{" "}
              {metric(state.report.subscribers, state.report.subscriberChange)}
            </div>
          </div>
          <p className="small text-secondary">
            {state.report.previous
              ? "Changes since " +
                new Date(state.report.previous).toLocaleString() +
                " include all traffic."
              : "Baseline saved. Changes appear after the next scan."}{" "}
            Referral requests are separate from views. A dash means unavailable.
          </p>
          {!!rows.length && (
            <input
              aria-label="Find a video"
              placeholder="Search by title or topic"
              className="form-control mb-2"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setLimit(3);
              }}
            />
          )}
          {matches.slice(0, limit).map((v) => (
            <article key={v.id} className="rounded border bg-white p-3 mb-2">
              <div className="small text-primary fw-semibold">
                {picks.includes(v.id) ? "Today’s pick · " : ""}
                {v.reason}
              </div>
              <a
                className="fw-semibold text-break"
                href={watch(v.id)}
                target="_blank"
                rel="noreferrer"
              >
                {v.title}
              </a>
              {query &&
                trackedTitles.get(v.id) &&
                trackedTitles.get(v.id) !== v.title && (
                  <div className="small text-secondary">
                    Tracked as {trackedTitles.get(v.id)}
                  </div>
                )}
              <p className="small my-2">
                Views {metric(v.views, v.delta)} · Likes{" "}
                {metric(v.likes, v.likeChange)} · Comments{" "}
                {metric(v.comments, v.commentChange)} · Referral requests{" "}
                {v.clicks ?? "—"}
              </p>
              <div>
                {v.search ? "Viewer search" : "Suggested topic"} · {v.topic}
              </div>
              <div>Suggested audience · {audienceFor(v.title).group}</div>
              <p className="mb-1">{v.action}</p>
              {v.place && (
                <p>
                  Last campaign selection · {v.place}. Eligibility is checked
                  again before posting.
                </p>
              )}
              {v.research && !v.discussion && (
                <p className="small text-secondary">
                  {v.research === "empty"
                    ? "No relevant public discussion found."
                    : v.research === "insufficient"
                      ? "Too few specific title words to search."
                      : "Research incomplete. No verified match."}
                </p>
              )}
              {v.discussion && (
                <p>
                  Audience research only ·{" "}
                  <a href={v.discussion.url} target="_blank" rel="noreferrer">
                    {v.discussion.title}
                  </a>
                </p>
              )}
              {v.related && (
                <div>
                  Related upload ·{" "}
                  <a
                    href={watch(v.related.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {v.related.title}
                  </a>
                  {!v.hold && v.draft && (
                    <details className="my-2">
                      <summary>Prepare a link for the related upload</summary>
                      <p>
                        After checking the fit, add this line to the description
                        of “{v.related.title}”.
                      </p>
                      <textarea
                        aria-label={"Watch next link for " + v.title}
                        className="form-control"
                        rows={3}
                        readOnly
                        onFocus={(e) => e.currentTarget.select()}
                        value={"Watch next — " + v.title + "\n" + watch(v.id)}
                      />
                    </details>
                  )}
                </div>
              )}
              {v.draft && (
                <details className="my-2">
                  <summary>Preview a sharing idea</summary>
                  <p style={{ whiteSpace: "pre-line" }}>{v.draft}</p>
                </details>
              )}
              <button
                type="button"
                disabled={disabled}
                className="btn btn-outline-primary btn-sm mt-2"
                onClick={() => review(v.id)}
              >
                Review tracked promotion
              </button>
            </article>
          ))}
          {matches.length > limit && (
            <button
              type="button"
              className="btn btn-link"
              onClick={() => setLimit((n) => n + 20)}
            >
              Show more ({matches.length - limit} remaining)
            </button>
          )}
          {!!rows.length &&
            !matches.length &&
            (otherTracked.length ? (
              <div>
                <p>Matches in your workspace outside this channel scan</p>
                {otherTracked.map(([id, title]) => (
                  <article
                    key={id}
                    className="rounded border bg-white p-3 mb-2"
                  >
                    <strong className="d-block">{title}</strong>
                    <button
                      type="button"
                      disabled={disabled}
                      className="btn btn-outline-primary btn-sm mt-2"
                      onClick={() => review(id)}
                    >
                      Review tracked promotion
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <p>No matching uploads.</p>
            ))}
        </>
      )}
    </section>
  );
}
