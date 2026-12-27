"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import styles from "./AcquisitionPanel.module.css";

type Destination = { historyRate?: number | null; key: string; channel: string; accountId: string; label: string; active: boolean; approved: boolean; verdict: string; reason: string };
type Source = { key: string; experiments: number; requests: number; requestsPerExperiment: number; verdict: string; verdictReason: string };
type Promotion = { id: string; channel: string; key: string; label: string; placeUrl: string | null; link: string | null; status: string; error: string | null; message: string; publishedAt: string | null; postId: string | null; clicks: number; tracked: boolean };
type Suggestion = { score?: number; title: string; url: string; platform: string; intent: string; matched: string[] };
type Audience = {
  group: string; selected: string | null; channel: string | null;
  measuring: boolean; quiet: boolean; until: string | null;
  requests: number | null; discovery: string | null;
};
type Performance = { metrics: { metric: string; target: number; change: number | null; remaining: number | null; source: string; status: string }[]; tracking: { status: string; checkedAt: string; httpStatus?: number } | null; conversion: { likes: number | null; comments: number | null; subscribersGained: number | null; subscribersLost: number | null; views: number | null; from: string | null; to: string | null }; actions: { stage: string; text: string }[] };
type Data = { performance?: Performance | null; discoveryDetails?: { checkedAt: string; engineVersion?: number; sources: { source: string; status: string; returned?: number; matched?: number }[] } | null; audience?: Audience; trackingReady: boolean; publishing: boolean; state: string; plan: { expiresAt: string; variants: { commentary: string }[] } | null; growthState: string; clickGoal: { target: number; latest: number | null } | null; destinations: Destination[]; sources: Source[]; promotions: Promotion[]; drafts: string[]; suggestions: Suggestion[] };

const states: Record<string, string> = {
  no_active_plan: "No plan is running.",
  tracking_unavailable: "Paused: tracked links need a permanent public address.",
  post_in_progress: "A post is queued or waiting for you to check it.",
  campaign_cooldown: "Waiting for a posting window. Check the account status below.",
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

export default function AcquisitionPanel({ campaignId, title, onSettings, children }: { campaignId: string; title: string; onSettings: () => void; children?: ReactNode }) {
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
  // Results only take up space once there is something to count or act on.
  const counted = data.promotions.some(p => p.status === "approved" || p.status === "pending" || (p.tracked && p.status === "published"));
  const results = <Results data={data} busy={busy} onShared={p => void change(p, "shared", "Marked as shared. Results show after 48 hours.")} onCancel={p => void change(p, "cancel", "Cancelled.")} />;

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

      {data.audience && <AudienceSummary audience={data.audience} data={data} />}
      {data.audience && data.performance && <GrowthPerformance data={data.performance} />}
      <Plan key={data.plan?.expiresAt || "new"} data={data} busy={busy} onSettings={onSettings}
        onStart={(destinations, messages) => void run(async () => { await call("/api/acquisition", "POST", { campaignId, approved: true, destinations, days: 7, variants: messages.map(commentary => ({ title: title.slice(0, 200), commentary })) }); return "Started. You do not need to do anything else."; })}
        onStop={() => void run(async () => { await call("/api/acquisition?campaignId=" + campaignId, "DELETE"); return "Stopped. Queued posts were cancelled."; })} />
      {counted && results}
          <Suggestions items={data.suggestions} disabled={busy || !data.trackingReady} onCreate={s => void run(async () => { await call("/api/promotions", "POST", { campaignId, place: (s.platform + ": " + s.title).slice(0, 120), placeUrl: s.url }); return "Link ready. Copy it from the results list."; })} />
      <details className={styles.more}>
        <summary>Details and extra tools</summary>
        <div className={styles.panel}>
          {!counted && results}

          <Community disabled={busy || !data.trackingReady} onCreate={(place, placeUrl) => run(async () => { await call("/api/promotions", "POST", { campaignId, place, placeUrl }); return "Link ready. Copy it from the results list."; })} />
          {children}
        </div>
      </details>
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
const placeRules: Record<string, string> = { "DEV Community": "Read the discussion and contribute original, relevant help. Disclose your own link only when genuinely useful.", "Stack Overflow": "Answer the question fully first. Add your link only if it helps, and say it is yours.", "Hacker News": "Join in only if you add something new. Say that the link is yours." };

function Suggestions({ items, disabled, onCreate }: { items: Suggestion[]; disabled: boolean; onCreate: (s: Suggestion) => void }) {
  if (!items.length) return null;
  return (
    <section className="card"><div className="card-body">
      <h2>Discussions about your topic</h2>
      <p className="text-secondary">Found automatically, best match first. Open one and read it before you decide. ReachBoost never posts here for you.</p>
      <ul className={styles.suggestions}>{items.map(s => <li key={s.url}>
        <div><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><small>{s.platform} · {s.score != null && `Relevance ${s.score}/100 · `}{intents[s.intent] ?? "Same topic"} · Matches: {s.matched.slice(0, 5).join(", ")}</small>{placeRules[s.platform] && <small>{placeRules[s.platform]}</small>}</div>
        <button type="button" className="btn btn-outline-primary" disabled={disabled} onClick={() => onCreate(s)} aria-label={"Create a link for: " + s.title}>Create link</button>
      </li>)}</ul>
    </div></section>
  );
}

function AudienceSummary({ audience: a, data }: { audience: Audience; data: Data }) {
  const [copyStatus, setCopyStatus] = useState("");
  const active = data.destinations.filter(d => d.active);
  const approved = active.filter(d => d.approved);
  const closed = ["paused", "stopped", "completed", "goal_achieved"].includes(data.growthState);
  const research = a.discovery === "unavailable" ? "Research unavailable"
    : !a.discovery ? "Research pending"
    : [data.suggestions.length + " new discussion matches", a.discovery === "partial" ? "partial results" : ""].filter(Boolean).join(" · ");
  const next = closed ? "Campaign paused or ended."
    : !data.trackingReady ? "Set up tracked links before sharing."
    : !active.length ? "Connect a posting account below."
    : !data.plan ? "Review the draft and choose an account below."
    : !data.publishing ? "Publishing is offline."
    : a.selected ? "Next eligible account on " + a.selected + ". Only approved messages can be sent."
    : data.state === "campaign_cooldown" ? "Waiting for an eligible posting window."
    : states[data.state] || "Review account availability below.";
  return (
    <section className="card" aria-label="Audience acquisition"><div className="card-body">
      <div className={styles.head}><h2>Audience acquisition</h2><span>{research}</span></div>
      <div className="row g-3 mb-3">
        <div className="col-md-4"><small className="text-secondary">Suggested audience</small><strong className="d-block">{a.group}</strong></div>
        <div className="col-md-4"><small className="text-secondary">Approved accounts</small><strong className="d-block">{approved.map(d => d.channel + " · " + d.label).join(", ") || "None"}</strong></div>
        <div className="col-md-4"><small className="text-secondary">Latest tracked post · first 48 hours</small>
          <strong className="d-block">{a.channel ? a.channel + " · " + (a.requests == null ? "No measurement" : a.requests + " link clicks") : "No tracked post yet"}</strong>
          {a.measuring && a.until && <small>Measuring until {day(a.until)}</small>}
        </div>
      </div>
      {data.discoveryDetails && <details className="mb-2"><summary>Discovery sources · {day(data.discoveryDetails.checkedAt)}</summary><ul className="mb-2">{data.discoveryDetails.sources?.map((s,i) => <li key={s.source+i}>{s.source}: {s.status === "ok" ? `${s.matched ?? "—"} relevant of ${s.returned ?? "—"} returned` : "Unavailable"}</li>)}</ul><small>Public research only. Relevance is not a guarantee of reach.</small></details>}
      <p className={styles.notice}><strong>Next step</strong> · {next}</p>
      {a.quiet && <p className="mt-2 mb-0">No clicks in 48 hours. Try another audience or a different opening. Automatic sharing stops on an account if its first two measured posts both get zero clicks.</p>}
      {data.plan && data.drafts.length > 0 && <details className="mt-2" open={a.quiet}>
        <summary>{a.quiet ? "Alternative draft for review" : "Preview a suggested post"}</summary>
        <p className="mt-2" style={{whiteSpace:"pre-line"}}>{data.drafts[0]}</p>
        <div className={styles.actions}>
          <button className="btn btn-sm btn-outline-primary" type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(data.drafts[0]); setCopyStatus("Copied. Add a tracked link before sharing."); }
            catch { setCopyStatus("Select and copy the text above."); }
          }}>Copy draft</button>
          <span role="status">{copyStatus}</span>
        </div>
        <small>Suggestion only. Your approved messages stay unchanged.</small>
      </details>}
      <p className={styles.small}>Clicks do not confirm YouTube views. Public discussions are for research only. Check the group rules before sharing.</p>
    </div></section>
  );
}

function GrowthPerformance({data}: {data: Performance}) {
  const c=data.conversion, t=data.tracking;
  const measurement=(n:number|null)=>n==null?"Not reported":n.toLocaleString("en-GB");
  const tracking: Record<string,string>={redirect_ok:"Public redirect verified (no click counted)",redirect_failed:"Redirect failed",redirect_unavailable:"Redirect not verified",configuration_missing:"Public URL missing",no_tracked_link:"No published tracked link"};
  return <section className="card"><div className="card-body">
    <h2>Organic growth performance</h2>
    {t && <p><strong>Tracking:</strong> {tracking[t.status] || t.status} · {day(t.checkedAt)}</p>}
    {data.metrics.length>0 && <div className="table-responsive"><table className={styles.table}><thead><tr><th>Target</th><th>Observed gain</th><th>Goal</th><th>Remaining</th></tr></thead><tbody>{data.metrics.map(m=><tr key={m.metric}><th scope="row">{m.metric}<small>{m.source}</small></th><td>{measurement(m.change)}</td><td>{measurement(m.target)}</td><td>{measurement(m.remaining)}</td></tr>)}</tbody></table></div>}
    <h3 className="h6 mt-3">Video-level owner analytics {c.from && c.to && <small>({c.from} – {c.to})</small>}</h3>
    <div className="row g-2 mb-3">{([["Likes",c.likes],["Comments",c.comments],["Subscribers gained",c.subscribersGained],["Subscribers lost",c.subscribersLost]] as [string,number|null][]).map(([label,value])=><div className="col-6 col-md-3" key={label}><small className="text-secondary">{label}</small><strong className="d-block">{measurement(value)}</strong></div>)}</div>
    <h3 className="h6">Recommended actions</h3><ul className="mb-1">{data.actions.map((a,i)=><li key={i}><strong>{a.stage}:</strong> {a.text}</li>)}</ul>
    <p className={styles.small}>YouTube owner reports may be delayed. These are observed results, not proof that any promotion caused growth. No automatic comments, likes or subscriptions.</p>
  </div></section>;
}

function Plan({ data, busy, onStart, onStop, onSettings }: { data: Data; busy: boolean; onStart: (destinations: { channel: string; accountId: string }[], messages: string[]) => void; onStop: () => void; onSettings: () => void }) {
  const available = data.destinations.filter(d => d.active);
  const [chosen, setChosen] = useState<string[]>(available.map(d => d.key));
  const [messages, setMessages] = useState(() => data.drafts.length ? data.drafts.slice(0, 2) : [""]);
  const [editing, setEditing] = useState(!data.drafts.length);
  const selected = available.filter(d => chosen.includes(d.key));
  const filled = messages.map(m => m.trim()).filter(Boolean);
  const strictest = Math.min(...selected.map(d => limits[d.channel] ?? 3000), 3000);
  const names = selected.map(d => `${d.label} (${d.channel})`).join(", ");

  if (data.plan) return (
    <section className="card"><div className="card-body">
      <h2>ReachBoost is sharing this for you</h2>
      <p>{!data.publishing && data.state !== "plan_finished" ? "Waiting: posting is switched off on the server." : states[data.state] ?? data.state}</p>
      <ul className={styles.places}>{data.destinations.filter(d => d.approved).map(d => <li key={d.key}><i className={"bi bi-" + icons[d.channel]} aria-hidden="true" /><span>{d.label}<small>{d.reason === "eligible" ? "Ready" : d.reason.charAt(0).toUpperCase() + d.reason.slice(1)}</small></span></li>)}</ul>
      <p className={styles.small}>{data.plan.variants.length} approved {data.plan.variants.length === 1 ? "post" : "posts"}. Ends {day(data.plan.expiresAt)}.</p>
      <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={onStop}>Stop</button>
    </div></section>
  );
  if (!available.length) return (
    <section className="card"><div className="card-body"><h2>Connect an account to share this</h2><p>ReachBoost posts for you on LinkedIn, Bluesky or Mastodon.</p><button type="button" className="btn btn-primary" onClick={onSettings}>Connect an account</button></div></section>
  );
  return (
    <section className="card"><div className="card-body">
      <h2>{messages.length === 1 ? "Your post is ready" : "Your posts are ready"}</h2>
      {available.some(d=>d.historyRate!=null) && <p className={styles.small}>Earlier YouTube campaigns · Average referral requests per post during the first 48 hours, from the last 30 days. {available.map(d=>d.label+" ("+d.channel+") "+(d.historyRate==null?"unmeasured":d.historyRate.toFixed(1))).join(" · ")}. Requests do not confirm views.</p>}
      {editing ? <>
        <fieldset className={styles.choices}><legend>Post to</legend>{available.map(d => <label key={d.key}><input type="checkbox" className="form-check-input" checked={chosen.includes(d.key)} onChange={e => setChosen(old => e.target.checked ? [...old, d.key] : old.filter(k => k !== d.key))} /><i className={"bi bi-" + icons[d.channel]} aria-hidden="true" />{d.label}</label>)}</fieldset>
        {messages.map((message, i) => <div key={i} className={styles.message}>
          <label htmlFor={"plan-message-" + i}>Post {i + 1}</label>
          <textarea id={"plan-message-" + i} className="form-control" rows={6} maxLength={3000} value={message} onChange={e => setMessages(old => old.map((m, n) => n === i ? e.target.value : m))} />
          <div><span>{message.length > strictest ? `${message.length} characters. Too long for ${selected.filter(d => message.length > limits[d.channel]).map(d => d.channel).join(" and ")}, so it is skipped there.` : `${message.length} characters`}</span>{messages.length > 1 && <button type="button" className="btn btn-sm btn-link" onClick={() => setMessages(old => old.filter((_, n) => n !== i))}>Remove</button>}</div>
        </div>)}
        {messages.length < 3 && <button type="button" className="btn btn-sm btn-outline-primary mb-3" onClick={() => setMessages(old => [...old, data.drafts.find(d => !old.includes(d)) || ""])}>Add a post</button>}
      </> : <ol className={styles.drafts}>{filled.map(m => <li key={m}>{m}</li>)}</ol>}
      {!data.publishing && <p className={styles.warning}><strong>Posting is switched off on the server.</strong> In Railway, set <code>REACHBOOST_PUBLISHING</code> to <code>on</code>. This page notices within a few minutes.</p>}
      <div className={styles.go}>
        <button type="button" className="btn btn-primary" disabled={busy || !selected.length || !filled.length || !data.trackingReady || !data.publishing} onClick={() => onStart(selected.map(d => ({ channel: d.channel, accountId: d.accountId })), filled)}>Approve and start</button>
        <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(old => !old)}>{editing ? "Done editing" : "Edit"}</button>
      </div>
      <p className={styles.small}>{selected.length ? `Approving lets ReachBoost post exactly this text publicly as ${names} during the next 7 days, at most one every 48 hours per account. It adds the link and counts the clicks for you.` : "Choose at least one account under Edit."}</p>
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

