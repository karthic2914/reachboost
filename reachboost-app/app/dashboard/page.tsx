"use client";

import { useEffect, useState } from "react";

type Platform = "LinkedIn" | "Facebook" | "YouTube";
type Stats = { title: string; channel?: string; thumbnail?: string | null; tags?: string[]; subscribers?: number | null; views: number | null; likes: number | null; comments: number | null; checkedAt: string };
type Discussion = { id: string; title: string; url: string; points: number; comments: number; date: string };
type Campaign = { id: string; platform: Platform; url: string; topic: string; audience: string; createdAt: string; baseline?: Stats; latest?: Stats };
const platforms: Platform[] = ["LinkedIn", "Facebook", "YouTube"];

function detect(value: string): Platform | "" {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return "";
    const host = u.hostname.toLowerCase();
    const matches = (domain: string) => host === domain || host.endsWith("." + domain);
    if (matches("linkedin.com")) return "LinkedIn";
    if (matches("facebook.com") || matches("fb.watch")) return "Facebook";
    if (matches("youtube.com") || host === "youtu.be") return "YouTube";
  } catch {}
  return "";
}
function videoId(value: string) {
  const u = new URL(value);
  return u.hostname === "youtu.be" ? u.pathname.split("/")[1] : u.searchParams.get("v") || u.pathname.split("/")[2] || "";
}

export default function Dashboard() {
  const [platform, setPlatform] = useState<Platform | "">("");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [audience, setAudience] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [ready, setReady] = useState(false);
  const [results, setResults] = useState<Discussion[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try { setCampaigns(JSON.parse(localStorage.getItem("reachboost-campaigns-v1") || "[]")); }
    catch { setError("Saved campaigns could not be loaded."); }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) {
      try { localStorage.setItem("reachboost-campaigns-v1", JSON.stringify(campaigns)); }
      catch { setError("Browser storage unavailable; changes may not persist."); }
    }
  }, [campaigns, ready]);

  async function discover(topic: string) {
    const response = await fetch("/api/discover?topic=" + encodeURIComponent(topic));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setResults(data.results);
    setNotice(data.results.length ? "Relevant Hacker News discussions found. Review community rules before sharing." : "No matching discussions found. Try a shorter topic.");
  }

  async function launch() {
    setError(""); setNotice(""); setResults([]);
    const detected = detect(url);
    if (!detected || (platform && platform !== detected)) { setError("Enter a valid HTTPS URL matching your platform."); return; }
    if (detected !== "YouTube" && !content.trim()) { setError("Enter a content topic."); return; }
    if (detected === "YouTube" && !/^[A-Za-z0-9_-]{11}$/.test(videoId(url))) { setError("Enter a YouTube video URL."); return; }
    setBusy(true);
    try {
      const stats = detected === "YouTube" ? await fetchStats(url) : undefined;
      const topic = content.trim() || stats?.tags?.slice(0, 2).join(" ").slice(0, 200) || stats?.title.slice(0, 200) || "";
      const campaign: Campaign = { id: crypto.randomUUID(), platform: detected, url: url.trim(), topic, audience: audience.trim(), createdAt: new Date().toISOString(), baseline: stats, latest: stats };
      setCampaigns(previous => [campaign, ...previous]);
      setSelected(campaign.id);
      setContent(topic);
      await discover(topic);
    } catch (e) { setError(e instanceof Error ? e.message : "Campaign failed."); }
    finally { setBusy(false); }
  }

  async function fetchStats(value: string): Promise<Stats> {
    const response = await fetch("/api/stats?id=" + encodeURIComponent(videoId(value)));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Statistics unavailable.");
    return data;
  }

  async function refresh(campaign: Campaign) {
    setError(""); setNotice(""); setBusy(true);
    try {
      const stats = await fetchStats(campaign.url);
      setCampaigns(previous => previous.map(c => c.id === campaign.id ? { ...c, baseline: c.baseline ?? stats, latest: stats } : c));
      setNotice("YouTube statistics updated.");
    } catch (e) { setError(e instanceof Error ? e.message : "Statistics unavailable."); }
    finally { setBusy(false); }
  }

  const current = campaigns.find(c => c.id === selected);
  const tracked = campaigns.filter(c => c.latest);
  const views = tracked.reduce((sum, c) => sum + (c.latest?.views ?? 0), 0);
  const engagements = tracked.reduce((sum, c) => sum + (c.latest?.likes ?? 0) + (c.latest?.comments ?? 0), 0);
  return (
    <div className="container py-4">
      <h1 className="fw-bold">Campaign Dashboard</h1>
      <p className="text-muted">Discover audiences. Measure real organic growth.</p>
      <div className="row g-3 mb-4">
        {[["Total Campaigns", campaigns.length], ["Tracked YouTube Views", tracked.length ? views : "—"], ["Reported Likes + Comments", tracked.length ? engagements : "—"]].map(([label, value]) => (
          <div className="col-md-4" key={label}><div className="card border-0 shadow-sm"><div className="card-body"><p className="text-muted">{label}</p><h2 className="fw-bold">{value}</h2></div></div></div>
        ))}
      </div>
      <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4">
        <h4 className="fw-bold">Create a Campaign</h4>
        <p className="text-muted">Find relevant discussions for an existing post. Nothing is posted automatically.</p>
        <form onSubmit={e => { e.preventDefault(); void launch(); }}>
          <label className="form-label">Select Platform</label>
          <div className="d-flex gap-3 flex-wrap mb-3">
            {platforms.map(p => <button key={p} type="button" aria-pressed={platform === p} className={"btn btn-" + p.toLowerCase() + (platform === p ? " active" : "")} onClick={() => setPlatform(p)}><i className={"bi bi-" + p.toLowerCase() + " me-2"} />{p}</button>)}
          </div>
          <label htmlFor="post-url" className="form-label">Social Media Post URL</label>
          <input id="post-url" type="url" required className="form-control mb-3" placeholder={"Enter your " + (platform || "social media") + " URL"} value={url} onChange={e => { setUrl(e.target.value); const p = detect(e.target.value); if (p) setPlatform(p); }} />
          <label htmlFor="topic" className="form-label">Content Topic {platform === "YouTube" ? "(optional — auto-suggested from video)" : ""}</label>
          <input id="topic" required={platform !== "YouTube"} maxLength={200} className="form-control mb-3" placeholder="e.g. AI coding tools" value={content} onChange={e => setContent(e.target.value)} />
          <label htmlFor="audience" className="form-label">Target Audience (optional)</label>
          <input id="audience" className="form-control mb-3" placeholder="e.g. Technology professionals" value={audience} onChange={e => setAudience(e.target.value)} />
          <button disabled={busy || !ready} className="btn btn-primary px-4"><i className="bi bi-rocket-takeoff me-2" />{busy ? "Working…" : "Boost My Reach"}</button>
        </form>
        {error && <div role="alert" className="alert alert-warning mt-3">{error}</div>}
        {notice && <div role="status" className="alert alert-info mt-3">{notice}</div>}
      </div></div>
      {current?.latest && <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4">
        <h4>YouTube Video Intelligence</h4>
        <h5>{current.latest.title}</h5>
        <p className="text-muted">{current.latest.channel}</p>
        <div className="row g-3 mb-3">
          {[["Views", current.latest.views], ["Likes", current.latest.likes], ["Comments", current.latest.comments], ["Channel subscribers", current.latest.subscribers]].map(([label, value]) => <div className="col-6 col-md-3" key={label}><div className="border rounded p-3"><small>{label}</small><h3>{typeof value === "number" ? value.toLocaleString() : "Unavailable"}</h3></div></div>)}
        </div>
        <p className="small text-muted">Reported by YouTube at {new Date(current.latest.checkedAt).toLocaleString()}. Subscriber count is channel-wide and may be rounded.</p>
        <p>Video tags: {current.latest.tags?.join(", ") || "Not available"}</p>
        <button className="btn btn-outline-primary" disabled={busy} onClick={() => void refresh(current)}>Refresh statistics</button>
        <h5 className="mt-4">Organic growth actions</h5>
        <ul><li>Share the video with relevant communities only where permitted.</li><li>Invite viewers to answer a specific question about the video.</li><li>Use YouTube Studio to review retention and thumbnail click-through rate.</li></ul>
        <p className="small text-muted">No automatic views, likes, comments or subscriptions are generated.</p>
      </div></div>}
      {current && <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4">
        <h4>Audience Discovery: {current.topic}</h4>
        <p className="text-muted">Public Hacker News discussions matched by topic. Audience filtering is not yet implemented.</p>
        <button className="btn btn-outline-primary mb-3" disabled={busy} onClick={async () => { setBusy(true); setError(""); setResults([]); try { await discover(current.topic); } catch { setError("Discovery unavailable."); } finally { setBusy(false); } }}>Refresh discussions</button>
        {results.map(r => <div className="border-top py-3" key={r.id}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a><div className="small text-muted">{r.points} points · {r.comments} comments · {r.date.slice(0, 10)}</div></div>)}
      </div></div>}
      <div className="card border-0 shadow-sm"><div className="card-body p-4">
        <h4 className="fw-bold">Recent Campaigns</h4>
        {!campaigns.length && <p className="text-muted text-center py-4">No campaigns yet.</p>}
        {campaigns.map(c => <div key={c.id} className="border-top py-3">
          <h5>{c.topic} <span className="badge text-bg-secondary">{c.platform}</span></h5>
          <a href={c.url} target="_blank" rel="noreferrer">Open original post</a>
          <p className="small text-muted">{c.audience || "Audience unspecified"}</p>
          {c.latest && <p>Views: {c.latest.views ?? "Unavailable"} · Likes: {c.latest.likes ?? "Unavailable"} · Comments: {c.latest.comments ?? "Unavailable"}<br />View change since first measurement: {c.latest.views != null && c.baseline?.views != null ? c.latest.views - c.baseline.views : "Unavailable"}<br /><small>Last checked: {new Date(c.latest.checkedAt).toLocaleString()}</small></p>}
          {c.platform === "YouTube" ? <button disabled={busy} className="btn btn-outline-primary btn-sm me-2" onClick={() => void refresh(c)}>Refresh real statistics</button> : <p className="small text-muted">Analytics integration pending platform authorization.</p>}
          <button disabled={busy} className="btn btn-outline-secondary btn-sm" onClick={() => { setSelected(c.id); setResults([]); setNotice(""); }}>View campaign</button>
        </div>)}
      </div></div>
    </div>
  );
}
