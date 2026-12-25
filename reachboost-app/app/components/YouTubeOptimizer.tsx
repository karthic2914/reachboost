"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./AcquisitionPanel.module.css";

type Snippet = { title: string; description: string; tags: string[] };
type Result = { days: number; winner: number | null; reason?: string; original?: { title: string; views: number | null }; variants?: { step: number; title: string; views: number | null; verdict: string }[] };
type Data = {
  access: "ready" | "not_connected" | "no_access"; current: Snippet | null; missing: string[];
  searchTerms: { term: string; views: number; inTitle: boolean }[]; suggestedBy: { id: string; title: string; views: number }[];
  analytics: { status: string; checkedAt: string; from?: string; to?: string; sources: { type: string; views: number }[]; views: number; averageSeconds: number | null; averagePercent: number | null; halfway: number | null } | null;
  plan: { status: string; days: number; original: string; titles: string[]; result: Result | null; next: { type: string; reason?: string; step?: number; until?: string } | null; changed: boolean } | null;
};
const sources: Record<string, string> = { YT_SEARCH: "YouTube search", RELATED_VIDEO: "Suggested videos", EXT_URL: "Other websites and apps", SUBSCRIBER: "Home and subscriptions", YT_CHANNEL: "Channel pages", YT_OTHER_PAGE: "Other YouTube pages", NO_LINK_OTHER: "Direct or unknown", NO_LINK_EMBEDDED: "Embedded players", PLAYLIST: "Playlists", YT_PLAYLIST_PAGE: "Playlist pages", NOTIFICATION: "Notifications", SHORTS: "Shorts feed", END_SCREEN: "End screens", ADVERTISING: "Ads", HASHTAGS: "Hashtags" };
const waiting: Record<string, string> = { authorization_required: "Connected. The first numbers arrive after the next worker run.", configuration_required: "YouTube settings are missing on the server. Add YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET.", reauthorization_required: "Google access has expired. Reconnect the channel in Settings.", ownership_unverified: "This video belongs to a different channel than the one you connected.", unavailable: "YouTube did not answer. ReachBoost will try again." };
const verdicts: Record<string, [string, string]> = { better: ["Clearly better", "working"], worse: ["Clearly worse", "unsuccessful"], no_clear_difference: ["No clear difference", ""], too_few_views: ["Too few views to tell", ""], mixed_with_promotion: ["Unclear: you promoted the video", ""], unknown: ["Not enough readings", ""] };
const day = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const count = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("en-GB");

async function call(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

export default function YouTubeOptimizer({ campaignId, onSettings }: { campaignId: string; onSettings: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const url = "/api/youtube/optimization?campaignId=" + campaignId;
  const load = useCallback(async () => { setData(await call(url)); }, [url]);
  useEffect(() => { const timer = window.setTimeout(() => load().catch(e => setMessage(e.message)), 0); return () => window.clearTimeout(timer); }, [load]);
  async function run(work: () => Promise<string>) {
    setBusy(true); setMessage("");
    try { setMessage(await work()); await load(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }

  if (!data) return <section className="card mb-2"><div className="card-body">{message || "Loading YouTube details…"}</div></section>;
  if (data.access !== "ready") return (
    <section className="card mb-2"><div className={"card-body " + styles.block}>
      <h2>YouTube traffic and titles</h2>
      <p>{data.access === "not_connected" ? "Connect your channel to see where viewers come from, how long they watch, and to test new titles." : "ReachBoost cannot open this video with the connected channel. Reconnect with the Google account that owns it."}</p>
      <button type="button" className="btn btn-primary" onClick={onSettings}>Connect YouTube in Settings</button>
    </div></section>
  );
  const a = data.analytics, reported = a && ["reported", "partial"].includes(a.status);
  return (
    <div className={styles.panel}>
      <p role="status" className={message ? styles.notice : "visually-hidden"}>{message}</p>
      <div className={styles.columns}>
        <TitleTest key={(data.plan?.status || "none") + data.current?.title} data={data} busy={busy}
          onStart={(versions, days) => void run(async () => { await call("/api/youtube/optimization", "POST", { campaignId, approved: true, original: data.current, versions, days }); return "Title test started."; })}
          onStop={restore => void run(async () => { await call(url + (restore ? "&restore=1" : ""), "DELETE"); return restore ? "The original will be put back shortly." : "Test stopped. The current title stays."; })} />
        <section className="card"><div className="card-body">
          <h2>Where viewers come from</h2>
          {!reported ? <p>{waiting[a?.status || "authorization_required"] || waiting.unavailable}</p> : <>
            {a.sources.length ? <ul className={styles.sources}>{a.sources.map(s => <li key={s.type}><span>{sources[s.type] || s.type}</span><b>{count(s.views)}</b></li>)}</ul> : <p>YouTube has not reported any sources for this video yet. It hides them when there are few views.</p>}
            {data.searchTerms.length > 0 && <><h3>What people searched for</h3><ul className={styles.sources}>{data.searchTerms.map(s => <li key={s.term}><span>{s.term}{!s.inTitle && <small>Not in your title</small>}</span><b>{count(s.views)}</b></li>)}</ul></>}
            {data.suggestedBy.length > 0 && <><h3>Suggested next to</h3><ul className={styles.sources}>{data.suggestedBy.map(s => <li key={s.id}><a href={"https://www.youtube.com/watch?v=" + s.id} target="_blank" rel="noreferrer">{s.title}</a><b>{count(s.views)}</b></li>)}</ul></>}
            {a.averagePercent != null && <p>Viewers watch {a.averagePercent}% on average{a.averageSeconds != null && ` (${Math.floor(a.averageSeconds / 60)}:${String(a.averageSeconds % 60).padStart(2, "0")})`}.{a.halfway != null && ` At the halfway point, ${a.halfway}% are still watching.`}</p>}
            <p className={styles.small}>{a.from && a.to && `Views from ${day(a.from)} to ${day(a.to)}. `}YouTube reports these a few days late.</p>
          </>}
        </div></section>
      </div>
    </div>
  );
}

function TitleTest({ data, busy, onStart, onStop }: { data: Data; busy: boolean; onStart: (versions: Snippet[], days: number) => void; onStop: (restore: boolean) => void }) {
  const current = data.current!, plan = data.plan;
  const [titles, setTitles] = useState([""]);
  const [description, setDescription] = useState(current.description);
  const [tags, setTags] = useState(current.tags.join(", "));
  const [days, setDays] = useState(7);
  const [approval, setApproval] = useState("");
  const filled = titles.map(t => t.trim()).filter(Boolean);
  const versions = filled.map(title => ({ title, description, tags: tags.split(",").map(t => t.trim()).filter(Boolean) }));
  const exact = JSON.stringify([versions, days]);

  if (plan?.status === "running") {
    const next = plan.next, live = next?.step;
    const state = next?.reason === "baseline" ? "Measuring your current title first" + (next.until && new Date(next.until) > new Date() ? ", until " + day(next.until) : "") + "." : next?.reason === "measuring" ? `Testing “${plan.titles[live ?? 0]}” until ${day(next.until!)}.` : next?.reason === "applying" ? "A change is waiting to be applied on YouTube. Publishing must be switched on." : "Preparing the next step.";
    return <section className="card"><div className="card-body">
      <h2>Title test</h2><p>{state}</p>
      <ol className={styles.versions}><li>{plan.original}<small>Original</small></li>{plan.titles.map((t, i) => <li key={t} aria-current={next?.reason === "measuring" && live === i ? "step" : undefined}>{t}</li>)}</ol>
      <div className={styles.actions}><button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => onStop(true)}>Stop and restore original</button>{plan.changed && <button type="button" className="btn btn-link" disabled={busy} onClick={() => onStop(false)}>Stop and keep current</button>}</div>
    </div></section>;
  }
  const result = plan?.result;
  return <section className="card"><div className="card-body">
    <h2>Title test</h2>
    {plan?.status === "needs_review" && <p className={styles.warning}>The last test stopped. {result?.reason}</p>}
    {plan?.status === "finished" && result?.variants && <>
      <p><strong>{result.winner === null ? "No title clearly beat your original, so the original stays." : `“${result.variants.find(v => v.step === result.winner)?.title}” won and is now live.`}</strong></p>
      <div className="table-responsive mb-3"><table className={styles.titles}><thead><tr><th scope="col">Title</th><th scope="col">Views in {result.days} days</th><th scope="col">Result</th></tr></thead><tbody>
        <tr><th scope="row">{result.original?.title}</th><td>{count(result.original?.views)}</td><td>Original</td></tr>
        {result.variants.map(v => <tr key={v.step}><th scope="row">{v.title}</th><td>{count(v.views)}</td><td><span className={styles.verdict} data-verdict={verdicts[v.verdict]?.[1]}>{verdicts[v.verdict]?.[0]}</span></td></tr>)}
      </tbody></table></div>
    </>}
    <p className="text-secondary">Each title runs for the same time. A new one stays only if it clearly gets more views. Otherwise your original returns.</p>
    <p>Now: <strong>{current.title}</strong></p>
    {data.missing.length > 0 && <p className={styles.small}>Topics from your video that the title does not mention: {data.missing.join(", ")}.</p>}
    {titles.map((title, i) => <label key={i} className={styles.message}>New title {i + 1}<input className="form-control" maxLength={100} value={title} onChange={e => setTitles(old => old.map((t, n) => n === i ? e.target.value : t))} /></label>)}
    {titles.length < 3 && <button type="button" className="btn btn-sm btn-outline-primary mb-3" onClick={() => setTitles(old => [...old, ""])}>Add a title</button>}
    <details className="mb-3"><summary>Description and tags (same for every new title)</summary>
      <label className={styles.message + " mt-2"}>Description<textarea className="form-control" rows={5} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label className={styles.message}>Tags, separated by commas<input className="form-control" value={tags} onChange={e => setTags(e.target.value)} /></label>
    </details>
    <label className={styles.days}>Time per title<select className="form-select" value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 14, 28].map(d => <option key={d} value={d}>{d} days</option>)}</select></label>
    <label className={styles.approve}><input type="checkbox" className="form-check-input" checked={approval === exact} onChange={e => setApproval(e.target.checked ? exact : "")} />I approve ReachBoost changing this video to these exact titles, description and tags, and putting the original back.</label>
    <button type="button" className="btn btn-primary" disabled={busy || !filled.length || approval !== exact} onClick={() => onStart(versions, days)}>Start title test</button>
  </div></section>;
}
