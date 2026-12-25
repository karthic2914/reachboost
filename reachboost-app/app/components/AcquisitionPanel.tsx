"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./AcquisitionPanel.module.css";

type Destination = { key: string; channel: string; accountId: string; label: string; active: boolean; approved: boolean; verdict: string; reason: string };
type Source = { key: string; experiments: number; requests: number; requestsPerExperiment: number; verdict: string; verdictReason: string };
type Promotion = { id: string; channel: string; key: string; label: string; placeUrl: string | null; link: string | null; status: string; error: string | null; message: string; publishedAt: string | null; postId: string | null; clicks: number; tracked: boolean };
type Suggestion = { title: string; url: string; platform: string; intent: string; matched: string[] };
type Data = { trackingReady: boolean; state: string; plan: { expiresAt: string; variants: { commentary: string }[] } | null; growthState: string; clickGoal: { target: number; latest: number | null } | null; destinations: Destination[]; sources: Source[]; promotions: Promotion[]; drafts: string[]; suggestions: Suggestion[] };

const states: Record<string, string> = {
  no_active_plan: "No plan is running.",
  tracking_unavailable: "Paused: tracked links need a permanent public address.",
  post_in_progress: "A post is queued or waiting for you to check it.",
  campaign_cooldown: "Resting for 24 hours between posts.",
  exploring: "Trying a place that has not been tested yet.",
  favouring_best_place: "Posting where you get the most clicks per post.",
  measuring: "Counting clicks for 48 hours before the next post.",
  needs_review: "A post failed and needs your decision.",
  all_places_unsuccessful: "Stopped: none of these places brought clicks. Try new messages or a different place.",
  plan_finished: "All approved messages have been used.",
};
const verdicts: Record<string, string> = { working: "Working", weak: "Weak so far", unsuccessful: "Not working", measuring: "Measuring", untested: "Not tested" };
const icons: Record<string, string> = { LinkedIn: "linkedin", Bluesky: "bluesky", Mastodon: "mastodon", Community: "people" };
const limits: Record<string, number> = { Bluesky: 300, Mastodon: 470, LinkedIn: 3000 };
const day = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function call(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

export default function AcquisitionPanel({ campaignId, title, onSettings }: { campaignId: string; title: string; onSettings: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await call("/api/acquisition?campaignId=" + campaignId)); }
    catch (e) { setError((e as Error).message); }
  }, [campaignId]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0), timer = window.setInterval(() => void load(), 60000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [load]);

  async function run(work: () => Promise<string>) {
    setBusy(true); setError(""); setNotice("");
    try { setNotice(await work()); await load(); return true; }
    catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  if (!data) return <section className="card mb-2"><div className="card-body">{error ? <p role="alert" className="mb-0">{error}</p> : "Loading results…"}</div></section>;

  const attention = data.promotions.filter(p => p.status === "failed" || p.status === "uncertain");
  const change = (p: Promotion, action: string, done: string) => run(async () => { await call("/api/promotions", "PATCH", { id: p.id, action }); return done; });

  return (
    <div className={styles.panel}>
      {!data.trackingReady && <p className={styles.warning}><strong>Tracked links are off.</strong> They need a permanent public address. Deploy ReachBoost and set <code>REACHBOOST_PUBLIC_URL</code> to it. Codespaces addresses stop working when the Codespace sleeps.</p>}
      {error && <p role="alert" className={styles.warning}>{error}</p>}
      <p role="status" className={notice ? styles.notice : "visually-hidden"}>{notice}</p>

      {attention.map(p => <section key={p.id} className={styles.warning}>
        <strong>{p.label} on {p.channel}: {p.status === "failed" ? "not posted" : "check whether this was posted"}</strong>
        <p>{p.error}</p>
        <div className={styles.actions}>
          {p.status === "failed" ? <>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void change(p, "retry", "Queued again.")}>Try again</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void change(p, "dismiss", "Post dropped.")}>Drop this post</button>
          </> : <>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void change(p, "confirm", "Marked as posted.")}>It is live</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void change(p, "not_published", "Marked as not posted. You can try again.")}>It is not there</button>
          </>}
        </div>
      </section>)}

      <Results data={data} busy={busy} onShared={p => void change(p, "shared", "Marked as shared. Results show after 48 hours.")} onCancel={p => void change(p, "cancel", "Cancelled.")} />
      <Suggestions items={data.suggestions} disabled={busy || !data.trackingReady} onCreate={s => void run(async () => { await call("/api/promotions", "POST", { campaignId, place: (s.platform + ": " + s.title).slice(0, 120), placeUrl: s.url }); return "Link ready. Copy it from the list above."; })} />
      <div className={styles.columns}>
        <Plan key={data.plan?.expiresAt || "new"} data={data} busy={busy} onSettings={onSettings}
          onStart={(destinations, messages, days) => void run(async () => { await call("/api/acquisition", "POST", { campaignId, approved: true, destinations, days, variants: messages.map(commentary => ({ title: title.slice(0, 200), commentary })) }); return "Plan started."; })}
          onStop={() => void run(async () => { await call("/api/acquisition?campaignId=" + campaignId, "DELETE"); return "Plan stopped. Queued posts were cancelled."; })} />
        <Community disabled={busy || !data.trackingReady} onCreate={(place, placeUrl) => run(async () => { await call("/api/promotions", "POST", { campaignId, place, placeUrl }); return "Link ready. Copy it from the list above."; })} />
      </div>
    </div>
  );
}

function Results({ data, busy, onShared, onCancel }: { data: Data; busy: boolean; onShared: (p: Promotion) => void; onCancel: (p: Promotion) => void }) {
  const [copied, setCopied] = useState("");
  const promotions = data.promotions.filter(p => p.status !== "cancelled" || p.clicks > 0);
  const places = [...new Set(promotions.map(p => p.key))].map(key => {
    const list = promotions.filter(p => p.key === key), source = data.sources.find(s => s.key === key);
    return { key, first: list[0], source, posts: list.filter(p => p.status === "published").length, clicks: list.reduce((n, p) => n + p.clicks, 0), tracked: list.some(p => p.tracked), waiting: list.find(p => p.status === "pending"), queued: list.find(p => p.status === "approved") };
  }).sort((a, b) => (b.source?.requestsPerExperiment ?? -1) - (a.source?.requestsPerExperiment ?? -1) || b.clicks - a.clicks);
  const total = places.reduce((n, p) => n + p.clicks, 0);

  async function copy(p: Promotion) {
    try { await navigator.clipboard.writeText(p.link || ""); setCopied(p.id); } catch { setCopied(""); }
  }
  return (
    <section className="card"><div className="card-body">
      <div className={styles.head}><h2>Which place brings people?</h2><span>{data.clickGoal ? `${total.toLocaleString("en-GB")} clicks. Goal: ${Number(data.clickGoal.latest ?? 0).toLocaleString("en-GB")} of ${Number(data.clickGoal.target).toLocaleString("en-GB")}` : `${total.toLocaleString("en-GB")} clicks`}</span></div>
      {!places.length ? <p className="text-secondary mb-0">Nothing shared yet. Start a plan or create a link for a community below.</p> :
        <div className="table-responsive"><table className={styles.table}>
          <thead><tr><th scope="col">Place</th><th scope="col">Posts</th><th scope="col">Clicks</th><th scope="col">Per post, first 48 h</th><th scope="col">Result</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>{places.map(p => {
            const verdict = p.source?.verdict || (p.posts && p.tracked ? "measuring" : "untested");
            return <tr key={p.key}>
              <th scope="row"><i className={"bi bi-" + (icons[p.first.channel] || "globe")} aria-hidden="true" /><span>{p.first.placeUrl ? <a href={p.first.placeUrl} target="_blank" rel="noreferrer">{p.first.label}</a> : p.first.label}{p.first.channel !== "Community" && <small>{p.first.channel}</small>}</span></th>
              <td>{p.posts}</td><td>{p.tracked ? p.clicks.toLocaleString("en-GB") : "Not tracked"}</td><td>{p.source ? Number(p.source.requestsPerExperiment.toFixed(1)).toLocaleString("en-GB") : "—"}</td>
              <td><span className={styles.verdict} data-verdict={verdict} title={p.source?.verdictReason}>{p.queued ? "Queued" : p.waiting ? "Waiting for you to post" : verdicts[verdict]}</span></td>
              <td><div className={styles.actions}>
                {p.waiting && <><button type="button" className="btn btn-sm btn-outline-primary" onClick={() => void copy(p.waiting!)}>{copied === p.waiting.id ? "Copied" : "Copy link"}</button><button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => onShared(p.waiting!)}>I shared it</button><button type="button" className="btn btn-sm btn-link" disabled={busy} onClick={() => onCancel(p.waiting!)}>Cancel</button></>}
                {p.queued && <button type="button" className="btn btn-sm btn-link" disabled={busy} onClick={() => onCancel(p.queued!)}>Cancel post</button>}
              </div></td>
            </tr>;
          })}</tbody>
        </table></div>}
      <p className={styles.small}>Previews and known bots are left out. Clicks are not the same as unique people or video views.</p>
    </div></section>
  );
}

const intents: Record<string, string> = { problem_solving: "Someone needs help", comparison: "People are comparing options", topic_interest: "Same topic" };
const placeRules: Record<string, string> = { "Stack Overflow": "Answer the question fully first. Add your link only if it helps, and say it is yours.", "Hacker News": "Join in only if you add something new. Say that the link is yours." };

function Suggestions({ items, disabled, onCreate }: { items: Suggestion[]; disabled: boolean; onCreate: (s: Suggestion) => void }) {
  if (!items.length) return null;
  return (
    <section className="card"><div className="card-body">
      <h2>Discussions about your topic</h2>
      <p className="text-secondary">Found automatically, best match first. Open one and read it before you decide. ReachBoost never posts here for you.</p>
      <ul className={styles.suggestions}>{items.map(s => <li key={s.url}>
        <div><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><small>{s.platform} · {intents[s.intent] ?? "Same topic"} · Matches: {s.matched.slice(0, 5).join(", ")}</small>{placeRules[s.platform] && <small>{placeRules[s.platform]}</small>}</div>
        <button type="button" className="btn btn-outline-primary" disabled={disabled} onClick={() => onCreate(s)} aria-label={"Create a link for: " + s.title}>Create link</button>
      </li>)}</ul>
    </div></section>
  );
}

function Plan({ data, busy, onStart, onStop, onSettings }: { data: Data; busy: boolean; onStart: (destinations: { channel: string; accountId: string }[], messages: string[], days: number) => void; onStop: () => void; onSettings: () => void }) {
  const available = data.destinations.filter(d => d.active);
  const [chosen, setChosen] = useState<string[]>(available.map(d => d.key));
  const [messages, setMessages] = useState(() => data.drafts.slice(0, 2));
  const [days, setDays] = useState(7);
  const [approval, setApproval] = useState("");
  const selected = available.filter(d => chosen.includes(d.key));
  const filled = messages.map(m => m.trim()).filter(Boolean);
  // Approval is kept as the exact plan, so any edit withdraws it.
  const exact = JSON.stringify([selected.map(d => d.key), filled, days]);
  const strictest = Math.min(...selected.map(d => limits[d.channel] ?? 3000), 3000);

  if (data.plan) return (
    <section className="card"><div className="card-body">
      <h2>Automatic plan</h2>
      <p>{states[data.state] ?? data.state}</p>
      <ul className={styles.places}>{data.destinations.filter(d => d.approved).map(d => <li key={d.key}><i className={"bi bi-" + icons[d.channel]} aria-hidden="true" /><span>{d.label}<small>{d.reason === "eligible" ? "Ready" : d.reason.charAt(0).toUpperCase() + d.reason.slice(1)}</small></span></li>)}</ul>
      <p className={styles.small}>{data.plan.variants.length} approved {data.plan.variants.length === 1 ? "message" : "messages"}. Ends {day(data.plan.expiresAt)}.</p>
      <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={onStop}>Stop plan</button>
    </div></section>
  );
  if (!available.length) return (
    <section className="card"><div className="card-body"><h2>Automatic plan</h2><p>Connect LinkedIn, Bluesky or Mastodon and ReachBoost can test your messages there.</p><button type="button" className="btn btn-primary" onClick={onSettings}>Connect an account</button></div></section>
  );
  return (
    <section className="card"><div className="card-body">
      <h2>Automatic plan</h2>
      <p className="text-secondary">Tries each place, then keeps posting where people click and stops where they do not. At most one post a day, and one every 48 hours per place.</p>
      <fieldset className={styles.choices}><legend>Post to</legend>{available.map(d => <label key={d.key}><input type="checkbox" className="form-check-input" checked={chosen.includes(d.key)} onChange={e => setChosen(old => e.target.checked ? [...old, d.key] : old.filter(k => k !== d.key))} /><i className={"bi bi-" + icons[d.channel]} aria-hidden="true" />{d.label}</label>)}</fieldset>
      {messages.map((message, i) => <div key={i} className={styles.message}>
        <label htmlFor={"plan-message-" + i}>Message {i + 1}</label>
        <textarea id={"plan-message-" + i} className="form-control" rows={4} maxLength={3000} value={message} onChange={e => setMessages(old => old.map((m, n) => n === i ? e.target.value : m))} />
        <div><span>{message.length > strictest ? `${message.length} characters. Too long for ${selected.filter(d => message.length > limits[d.channel]).map(d => d.channel).join(" and ")}, so it is skipped there.` : `${message.length} characters`}</span>{messages.length > 1 && <button type="button" className="btn btn-sm btn-link" onClick={() => setMessages(old => old.filter((_, n) => n !== i))}>Remove</button>}</div>
      </div>)}
      {messages.length < 3 && <button type="button" className="btn btn-sm btn-outline-primary mb-3" onClick={() => setMessages(old => [...old, data.drafts.find(d => !old.includes(d)) || ""])}>Add a message</button>}
      <label className={styles.days}>Run for<select className="form-select" value={days} onChange={e => setDays(Number(e.target.value))}>{[3, 5, 7].map(d => <option key={d} value={d}>{d} days</option>)}</select></label>
      <label className={styles.approve}><input type="checkbox" className="form-check-input" checked={approval === exact} onChange={e => setApproval(e.target.checked ? exact : "")} />I approve these exact messages as public posts on the accounts I ticked.</label>
      <button type="button" className="btn btn-primary" disabled={busy || approval !== exact || !selected.length || !filled.length || !data.trackingReady} onClick={() => onStart(selected.map(d => ({ channel: d.channel, accountId: d.accountId })), filled, days)}>Start plan</button>
    </div></section>
  );
}

function Community({ disabled, onCreate }: { disabled: boolean; onCreate: (place: string, url: string) => Promise<boolean> }) {
  const [place, setPlace] = useState("");
  const [url, setUrl] = useState("");
  return (
    <section className="card"><div className="card-body">
      <h2>Share in a community yourself</h2>
      <p className="text-secondary">Get a separate link for each group or forum, so you can see which one works. Check its rules on links first. Many remove self-promotion, and Stack Overflow requires you to say it is yours.</p>
      <form onSubmit={async e => { e.preventDefault(); if (await onCreate(place, url)) { setPlace(""); setUrl(""); } }}>
        <label className={styles.message}>Place<input className="form-control" required maxLength={120} placeholder="r/webdev" value={place} onChange={e => setPlace(e.target.value)} /></label>
        <label className={styles.message}>Link to the place (optional)<input type="url" className="form-control" placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} /></label>
        <button className="btn btn-primary" disabled={disabled || !place.trim()}>Create tracked link</button>
      </form>
    </div></section>
  );
}
