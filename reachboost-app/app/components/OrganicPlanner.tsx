"use client";

import { useState } from "react";
import { dayFor, draft, type Page, type Video } from "../lib/organic";

type Entry = Video & { text: string; done: boolean };
type Plan = { start: string; days: number; entries: Entry[] };

function dateAt(start: string, day: number) {
  const date = new Date(start + "T12:00:00");
  date.setDate(date.getDate() + day - 1);
  return date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});
}

export default function OrganicPlanner({channel,name}:{channel:string;name:string}) {
  const key = "reachboost:organic:" + channel;
  const [open,setOpen] = useState(false);
  const [videos,setVideos] = useState<Video[]>([]);
  const [loaded,setLoaded] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [selected,setSelected] = useState<string[]>([]);
  const [audience,setAudience] = useState("");
  const [days,setDays] = useState(7);
  const [plan,setPlan] = useState<Plan|null>(null);
  const [start,setStart] = useState("");
  const chosen = videos.filter(v=>selected.includes(v.id));

  async function load() {
    setBusy(true);
    setLoaded(false);
    setNotice("");
    let page = "";
    const found = new Map<string,Video>();
    const seen = new Set<string>();
    try {
      do {
        seen.add(page);
        const response = await fetch("/api/youtube/library?" + new URLSearchParams({channel,page}),{cache:"no-store"});
        const data: Page & {error?:string} = await response.json();
        if (!response.ok) throw Error(data.error || "Could not load videos.");
        for (const video of data.videos) found.set(video.id,video);
        page = data.next;
        if (page && seen.has(page)) throw Error("Repeated YouTube page. Please retry.");
      } while (page);
      setVideos([...found.values()]);
      setSelected(old=>old.filter(id=>found.has(id)));
      setLoaded(true);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not refresh videos.");
    } finally { setBusy(false); }
  }

  function toggle() {
    if (!open) {
      if (!start) {
        const now = new Date();
        setStart(new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10));
        try {
          const saved = JSON.parse(localStorage.getItem(key) || "null");
          if (Array.isArray(saved?.entries)) setPlan(saved);
        } catch { /* Storage may be disabled. */ }
      }
      void load();
    }
    setOpen(!open);
  }

  function save(value: Plan) {
    setPlan(value);
    try { localStorage.setItem(key,JSON.stringify(value)); setNotice("Saved in this browser only."); }
    catch { setNotice("Browser storage unavailable. Changes are temporary."); }
  }

  function create() {
    if (plan && !window.confirm("Replace your saved plan and its checkmarks?")) return;
    save({start,days,entries:chosen.map(v=>({...v,text:draft(v,audience),done:false}))});
  }

  return <section className="border rounded-3 p-3 mb-3">
    <button type="button" className="btn btn-outline-primary" disabled={busy} aria-expanded={open} onClick={toggle}>
      {open ? "Close plan" : "Plan free promotion"} · {name}
    </button>
    {open && <div className="mt-3">
      <p><strong>$0 ad spend</strong> · Prepare posts to share yourself where allowed. Audience wording only changes the draft. Nothing is published automatically.</p>
      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={()=>void load()}>{busy?"Loading public videos…":"Refresh counts"}</button>
      <p role="status" className="mt-2">{notice}</p>
      {loaded && <fieldset disabled={busy}>
        <legend className="h6">Public videos ({videos.length})</legend>
        <label><input type="checkbox" checked={videos.length>0 && chosen.length===videos.length} onChange={e=>setSelected(e.target.checked?videos.map(v=>v.id):[])}/> Select all</label>
        <div className="overflow-auto my-2" style={{maxHeight:240}}>
          {videos.map(v=><label key={v.id} className="d-block py-1">
            <input type="checkbox" checked={selected.includes(v.id)} onChange={e=>setSelected(e.target.checked?[...selected,v.id]:selected.filter(id=>id!==v.id))}/> {v.title} · {v.views??"—"} views · {v.likes??"—"} likes
          </label>)}
        </div>
        <div className="row g-2">
          <label className="col-md-6">Audience (optional)<input className="form-control" placeholder="e.g. web developers" maxLength={120} value={audience} onChange={e=>setAudience(e.target.value)}/></label>
          <label className="col-md-3">Start date<input type="date" className="form-control" value={start} onChange={e=>setStart(e.target.value)}/></label>
          <label className="col-md-3">Spread over<select className="form-select" value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,14,30].map(n=><option key={n} value={n}>{n} days</option>)}</select></label>
        </div>
        {chosen.length>days && <p>Extended to {chosen.length} days to keep one video per day.</p>}
        <button type="button" className="btn btn-primary my-3" disabled={!chosen.length||!start} onClick={create}>{plan?"Replace plan":"Create plan"} ({chosen.length})</button>
      </fieldset>}
      {plan && <div>
        <h3 className="h6">Sharing calendar · {plan.entries.filter(e=>e.done).length}/{plan.entries.length} shared</h3>
        <p>Changes since planning include traffic from all sources. Refresh counts to check progress.</p>
        {plan.entries.map((entry,i)=>{
          const current = videos.find(v=>v.id===entry.id);
          const update = (change:Partial<Entry>)=>save({...plan,entries:plan.entries.map(v=>v.id===entry.id?{...v,...change}:v)});
          return <details key={entry.id} className="border-top py-2">
            <summary>{entry.done?"✓ ":""}{dateAt(plan.start,dayFor(i,plan.entries.length,plan.days))} · {entry.title}</summary>
            {loaded && current ? <>
              <p>Views {entry.views??"—"} → {current.views??"—"} · Likes {entry.likes??"—"} → {current.likes??"—"}</p>
              <textarea aria-label={"Draft for "+entry.title} className="form-control mb-2" rows={5} value={entry.text} onChange={e=>update({text:e.target.value})}/>
              <button type="button" className="btn btn-sm btn-outline-primary me-3" onClick={async()=>{try{await navigator.clipboard.writeText(entry.text);setNotice("Draft copied.");}catch{setNotice("Select and copy the draft manually.");}}}>Copy draft</button>
              <label><input type="checkbox" checked={entry.done} onChange={e=>update({done:e.target.checked})}/> I shared this</label>
            </> : <p>Public video unavailable. Refresh before sharing.</p>}
          </details>;
        })}
      </div>}
    </div>}
  </section>;
}
