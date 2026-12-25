"use client";

import { useCallback, useEffect, useState } from "react";

type Account = { id: string; channel: string; handle: string; service_url: string };
const help: Record<string, string> = {
  Bluesky: "In Bluesky, open Settings, Privacy and security, App passwords, and create one for ReachBoost.",
  Mastodon: "On your Mastodon server, open Preferences, Development, New application. Tick read:accounts and write:statuses, then copy the access token.",
};

export default function ChannelConnections() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [youtube, setYoutube] = useState<string[]>([]);
  const [channel, setChannel] = useState("Bluesky");
  const [handle, setHandle] = useState("");
  const [service, setService] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/channels", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setAccounts(data.accounts); setYoutube(data.youtube.map((y: { channel_title: string }) => y.channel_title));
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => load().catch(e => setMessage(e.message)), 0); return () => window.clearTimeout(timer); }, [load]);

  async function run(work: () => Promise<string>) {
    setBusy(true); setMessage("");
    try { setMessage(await work()); } catch (e) { setMessage(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  }
  async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  return (
    <div className="card-body">
      {accounts.map(a => <div key={a.id} className="d-flex align-items-center gap-2 border-bottom py-2"><i className={"bi bi-" + a.channel.toLowerCase()} aria-hidden="true" /><div className="flex-grow-1"><strong>{a.handle}</strong><div className="small text-secondary">{a.channel}{a.channel === "Mastodon" && " on " + new URL(a.service_url).hostname}</div></div><button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void run(async () => { await request("/api/channels?id=" + a.id, "DELETE"); await load(); return a.channel + " disconnected."; })}>Disconnect</button></div>)}
      <form className="py-3" onSubmit={e => { e.preventDefault(); void run(async () => { const saved = await request("/api/channels", "POST", { channel, handle, service, secret }); setHandle(""); setSecret(""); await load(); return "Connected as " + saved.handle + "."; }); }}>
        <div className="row g-2 align-items-end">
          <label className="col-md-3">Channel<select className="form-select mt-1" value={channel} onChange={e => { setChannel(e.target.value); setSecret(""); setMessage(""); }}><option>Bluesky</option><option>Mastodon</option></select></label>
          {channel === "Bluesky"
            ? <label className="col-md-3">Handle<input className="form-control mt-1" required placeholder="you.bsky.social" value={handle} onChange={e => setHandle(e.target.value)} /></label>
            : <label className="col-md-3">Server<input type="url" className="form-control mt-1" required placeholder="https://mastodon.social" value={service} onChange={e => setService(e.target.value)} /></label>}
          <label className="col-md-4">{channel === "Bluesky" ? "App password" : "Access token"}<input type="password" autoComplete="off" className="form-control mt-1" required value={secret} onChange={e => setSecret(e.target.value)} /></label>
          <div className="col-md-2"><button className="btn btn-primary w-100" disabled={busy}>{busy ? "Checking…" : "Connect"}</button></div>
        </div>
        <p className="small text-secondary mt-2 mb-0">{help[channel]} It is stored encrypted.</p>
      </form>
      <div className="d-flex align-items-center gap-2 border-top pt-3"><i className="bi bi-youtube" aria-hidden="true" /><div className="flex-grow-1"><strong>YouTube channel analytics</strong><div className="small text-secondary">{youtube.length ? "Connected: " + youtube.join(", ") : "Connect to see where your viewers come from."}</div></div><button type="button" className="btn btn-sm btn-outline-primary" disabled={busy} onClick={() => void run(async () => { window.location.assign((await request("/api/auth/youtube", "POST")).authorizationUrl); return "Opening Google…"; })}>{youtube.length ? "Reconnect" : "Connect"}</button></div>
      <p role="status" className="mt-3 mb-0">{message}</p>
    </div>
  );
}
