"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./AcquisitionPanel.module.css";

type Snippet = { title: string; description: string; tags: string[] };
type Suggestions = { items: { goal: string; text: string; auto: boolean }[]; improved: Snippet };
type Edit = { status: string; error: string | null; appliedAt: string | null; title: string; before: Snippet; gained: number | null; live: boolean };
type Data = { access: string; publishing: boolean; current: Snippet | null; suggestions: Suggestions | null; edit: Edit | null; plan: { status: string } | null };
const goals: [string, string, string][] = [["views", "More views", "eye"], ["likes", "More likes and comments", "hand-thumbs-up"], ["subscribers", "More subscribers", "person-plus"]];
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
      <h2>Improve this video on YouTube</h2>
      {error && <p role="alert" className={styles.warning}>{error}</p>}
      {waiting ? <p role="status">{data.publishing ? `Updating your video on YouTube. This takes about a minute.` : "Your change is saved, but posting is switched off on the server."}</p> : <>
        {edit?.live && <p role="status" className={styles.notice}>Updated on YouTube{edit.appliedAt && " " + new Date(edit.appliedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. {edit.gained == null ? "Views are counted from here." : `${edit.gained.toLocaleString("en-GB")} new ${edit.gained === 1 ? "view" : "views"} since.`} <button type="button" className="btn btn-sm btn-link" disabled={busy || !data.publishing} onClick={() => void save(edit.before)}>Undo</button></p>}
        {edit && ["stale", "cancelled"].includes(edit.status) && <p className={styles.warning}>The last change was not made. {edit.error}</p>}
        <Editor key={JSON.stringify(data.current)} current={data.current} suggestions={data.suggestions} disabled={busy || !data.publishing} onSave={save} />
        {!data.publishing && <p className={styles.small}>Posting is switched off on the server, so YouTube cannot be updated right now.</p>}
      </>}
    </div></section></div>
  );
}

const added = (before: string, after: string) => after.startsWith(before.trimEnd()) ? after.slice(before.trimEnd().length).trim() : "";

function Editor({ current, suggestions, disabled, onSave }: { current: Snippet; suggestions: Suggestions | null; disabled: boolean; onSave: (version: Snippet) => Promise<void> }) {
  const start = suggestions?.improved ?? current;
  const [title, setTitle] = useState(start.title);
  const [description, setDescription] = useState(start.description);
  const [tags, setTags] = useState(start.tags.join(", "));
  const [editing, setEditing] = useState(false);
  const version = { title: title.trim(), description, tags: tags.split(",").map(t => t.trim()).filter(Boolean) };
  const changes = { title: version.title !== current.title, description: version.description !== current.description, tags: JSON.stringify(version.tags) !== JSON.stringify(current.tags) };
  const changed = changes.title || changes.description || changes.tags, extra = added(current.description, description), newTags = version.tags.filter(t => !current.tags.includes(t));
  const items = suggestions?.items ?? [];
  return <>
    <p>Title now: <strong>{current.title}</strong></p>
    <div className={styles.goals}>{goals.map(([goal, name, icon]) => { const list = items.filter(i => i.goal === goal); return list.length > 0 && <section key={goal}>
      <h3><i className={"bi bi-" + icon} aria-hidden="true" />{name}</h3>
      <ul>{list.map(i => <li key={i.text}>{i.text}<small>{i.auto ? "Smart Boost does this" : "You do this"}</small></li>)}</ul>
    </section>; })}</div>
    {editing ? <>
      <label className={styles.message}>Title<input className="form-control" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className={styles.message}>Description<textarea className="form-control" rows={10} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label className={styles.message}>Tags, separated by commas<input className="form-control" value={tags} onChange={e => setTags(e.target.value)} /></label>
    </> : changed ? <div className={styles.changes}>
      <h3>Smart Boost will change this on YouTube</h3>
      <dl>
        {changes.title && <><dt>New title</dt><dd>{version.title}</dd></>}
        {changes.description && <><dt>{extra ? "Added to the end of the description" : "New description"}</dt><dd>{extra || version.description}</dd></>}
        {changes.tags && <><dt>{newTags.length ? "Added tags" : "Tags"}</dt><dd>{(newTags.length ? newTags : version.tags).join(", ") || "None"}</dd></>}
      </dl>
    </div> : <p>Smart Boost has nothing left to change here. The rest is up to you.</p>}
    <div className={styles.go}>
      {(changed || editing) && <button type="button" className="btn btn-primary" disabled={disabled || !changed || !version.title} onClick={() => void onSave(version)}>Smart Boost</button>}
      <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(old => !old)}>{editing ? "Done editing" : "Edit"}</button>
    </div>
    {(changed || editing) && <p className={styles.small}>Clicking Smart Boost changes your public video to exactly this. You can undo it here. It makes the video easier to find and act on, but cannot promise a number of views.</p>}
  </>;
}
