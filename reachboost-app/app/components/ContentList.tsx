"use client";

import { useCallback, useEffect, useState } from "react";
import ChannelEngine from "./ChannelEngine";
import OrganicPlanner from "./OrganicPlanner";
import styles from "./ContentList.module.css";

type Item = { id: string; platform: string; url: string; topic: string; latest?: { views: number | null }; baseline?: { views: number | null }; manual?: { reach: number }; workflow?: { tracked_clicks?: number } };
type Channel = { channel_id: string; channel_title: string; follow: boolean; followed_at: string | null; follow_error: string | null };
const count = (value: number) => value.toLocaleString("en-GB");
const NEWEST = 3;
const videoId = (url: string) => url.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/)?.[1];

/** Everything ReachBoost watches, with a one-click way to open it and to follow a whole channel. */
export default function ContentList<T extends Item>({ campaigns, signedIn, busy, onPrepare, onOpen }: { campaigns: T[]; signedIn: boolean; busy: boolean; onPrepare: (url:string)=>void; onOpen: (campaign: T) => void }) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch("/api/channels", { cache: "no-store" });
    if (response.ok) setChannels((await response.json()).youtube);
  }, []);
  useEffect(() => { if (!signedIn) return; const timer = window.setTimeout(() => void load().catch(() => {}), 0); return () => window.clearTimeout(timer); }, [signedIn, load]);

  async function follow(channel: Channel, on: boolean) {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/channels", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channelId: channel.channel_id, follow: on }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage(on ? "Your videos will appear here within a couple of minutes." : "New videos will no longer be added. The ones here stay.");
      await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "This could not be saved."); }
    finally { setSaving(false); }
  }

  const trackedTitles = new Map<string, string>();
  for (const campaign of campaigns) {
    const id = campaign.platform === "YouTube" && videoId(campaign.url);
    if (id && !trackedTitles.has(id)) trackedTitles.set(id, campaign.topic);
  }

  return (
    <section className={"card " + styles.list} aria-labelledby="content-heading"><div className="card-body">
      <h2 id="content-heading">Your content</h2>
      {signedIn && channels.map(c => <ChannelEngine key={c.channel_id} channel={c.channel_id} name={c.channel_title} trackedTitles={trackedTitles} disabled={busy} review={id=>{
        const existing=campaigns.find(v=>v.platform==="YouTube" && videoId(v.url)===id);
        if(existing) onOpen(existing);
        else onPrepare("https://www.youtube.com/watch?v="+id);
      }}/>)}
      {signedIn && channels.map(c => <OrganicPlanner key={c.channel_id} channel={c.channel_id} name={c.channel_title}/>)}
      {channels.map(c => <div key={c.channel_id} className={styles.channel}>
        <div><strong>{c.channel_title}</strong><small>{c.follow_error ? c.follow_error + " Trying again within the hour." : c.follow ? "New public videos are added automatically." : "Follow your channel to add your latest 10 videos and every new one. Nothing is posted."}</small></div>
        <button type="button" className={"btn " + (c.follow ? "btn-outline-secondary" : "btn-primary")} disabled={saving} onClick={() => void follow(c, !c.follow)}>{c.follow ? "Stop following" : "Follow my channel"}</button>
      </div>)}
      {message && <p role="status">{message}</p>}
      {!campaigns.length && <p className="text-secondary mb-0">Nothing here yet. Paste a link above{channels.length ? ", or follow your channel" : ""}.</p>}
      <ul>{(showAll ? campaigns : campaigns.slice(0, NEWEST)).map(c => {
        const views = c.latest?.views ?? c.manual?.reach, gained = c.latest?.views != null && c.baseline?.views != null ? c.latest.views - c.baseline.views : 0, clicks = c.workflow?.tracked_clicks ?? 0, id = c.platform === "YouTube" && videoId(c.url);
        return <li key={c.id}>
          <span className={styles.thumb}>{id
            // eslint-disable-next-line @next/next/no-img-element -- small public thumbnail served by YouTube
            ? <img src={"https://i.ytimg.com/vi/" + id + "/mqdefault.jpg"} alt="" loading="lazy" /> : <i className={"bi bi-" + c.platform.toLowerCase()} aria-hidden="true" />}</span>
          <div><strong>{c.topic}</strong><small>{[c.platform, views != null ? count(views) + (c.platform === "YouTube" ? " views" : " reach") : "Not measured yet", gained > 0 && "+" + count(gained) + " since added", clicks > 0 && count(clicks) + (clicks === 1 ? " click" : " clicks")].filter(Boolean).join(" · ")}</small></div>
          <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={() => onOpen(c)} aria-label={"Open " + c.topic}>Open</button>
        </li>;
      })}</ul>
      {campaigns.length > NEWEST && <button type="button" className="btn btn-link px-0" aria-expanded={showAll} onClick={() => setShowAll(old => !old)}>{showAll ? "Show only the newest" : `Show ${campaigns.length - NEWEST} older`}</button>}
    </div></section>
  );
}
