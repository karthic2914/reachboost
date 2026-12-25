"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./AcquisitionPanel.module.css";

type Snippet = { title: string; description: string; tags: string[] };
type Edit = { status: string; error: string | null; appliedAt: string | null; title: string; before: Snippet; gained: number | null; live: boolean };
type Data = { access: string; publishing: boolean; current: Snippet | null; suggestion: { title: string; reason: string } | null; edit: Edit | null; plan: { status: string } | null };
const pending = ["approved", "processing", "uncertain"];

/** Changes the video's text on YouTube with one approval. */
export default function YouTubeUpdate({ campaignId }: { campaignId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const url = "/api/youtube/optimization?campaignId=" + campaignId;
  const load = useCallback(async () => {
    const response = await fetch(url, { cache: "no-store" });
    if (response.ok) setData(await response.json());
  }, [url]);
  const waiting = !!data?.edit && pending.includes(data.edit.status);
  useEffect(() => {
    const first = window.setTimeout(() => void load().catch(() => {}), 0), timer = window.setInterval(() => void load().catch(() => {}), waiting ? 5000 : 300000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [load, waiting]);

  async function save(version: Snippet) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/youtube/optimization", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campaignId, approved: true, original: data?.current, version }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Something went wrong. Try again.");
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  // Connecting a channel and running title tests are handled under Details.
  if (!data?.current || data.access !== "ready" || data.plan?.status === "running") return null;
  const edit = data.edit;
  return (
    <div className={styles.panel}><section className="card"><div className="card-body">
      <h2>Your video on YouTube</h2>
      {error && <p role="alert" className={styles.warning}>{error}</p>}
      {waiting ? <p role="status">{data.publishing ? `Changing the title to “${edit!.title}”. This takes about a minute.` : "Your change is saved, but posting is switched off on the server."}</p> : <>
        {edit?.live && <p role="status" className={styles.notice}>Updated on YouTube{edit.appliedAt && " " + new Date(edit.appliedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. {edit.gained == null ? "Views are counted from here." : `${edit.gained.toLocaleString("en-GB")} new ${edit.gained === 1 ? "view" : "views"} since.`} <button type="button" className="btn btn-sm btn-link" disabled={busy || !data.publishing} onClick={() => void save(edit.before)}>Undo</button></p>}
        {edit && ["stale", "cancelled"].includes(edit.status) && <p className={styles.warning}>The last change was not made. {edit.error}</p>}
        <Editor key={JSON.stringify(data.current)} current={data.current} suggestion={data.suggestion} disabled={busy || !data.publishing} onSave={save} />
        {!data.publishing && <p className={styles.small}>Posting is switched off on the server, so YouTube cannot be updated right now.</p>}
      </>}
    </div></section></div>
  );
}

function Editor({ current, suggestion, disabled, onSave }: { current: Snippet; suggestion: Data["suggestion"]; disabled: boolean; onSave: (version: Snippet) => Promise<void> }) {
  const [title, setTitle] = useState(suggestion?.title ?? current.title);
  const [description, setDescription] = useState(current.description);
  const [tags, setTags] = useState(current.tags.join(", "));
  const version = { title: title.trim(), description, tags: tags.split(",").map(t => t.trim()).filter(Boolean) };
  const changed = JSON.stringify(version) !== JSON.stringify({ title: current.title, description: current.description, tags: current.tags });
  return <>
    <p className="mb-2">Title now: <strong>{current.title}</strong></p>
    {suggestion && <p className="text-secondary">{suggestion.reason}</p>}
    <label className={styles.message}>{suggestion ? "Suggested title" : "Title"}<input className="form-control" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
    <details className="mb-3"><summary>Description and tags</summary>
      <label className={styles.message + " mt-2"}>Description<textarea className="form-control" rows={8} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label className={styles.message}>Tags, separated by commas<input className="form-control" value={tags} onChange={e => setTags(e.target.value)} /></label>
    </details>
    <button type="button" className="btn btn-primary" disabled={disabled || !changed || !version.title} onClick={() => void onSave(version)}>Update on YouTube</button>
    <p className={styles.small}>This changes your public video to exactly this text. You can undo it here.</p>
  </>;
}
