"use client";
import { useEffect, useState } from "react";
type Post = {id:string;title:string;platform:string;topic:string;clicks:string};
export default function Discover() {
  const [posts,setPosts]=useState<Post[]>([]);
  const [query,setQuery]=useState("");
  const [platform,setPlatform]=useState("");
  const [status,setStatus]=useState("Loading content…");
  useEffect(()=>{fetch("/api/distribution",{cache:"no-store"}).then(async r=>{if(!r.ok) throw Error();setPosts(await r.json());setStatus("");}).catch(()=>setStatus("Content unavailable. Please try again."));},[]);
  const filtered=posts.filter(p=>(!platform||p.platform===platform)&&(p.title+" "+p.topic).toLowerCase().includes(query.toLowerCase()));
  return <div className="container py-5">
    <h1 className="fw-bold">Discover content</h1>
    <p className="text-secondary">Explore community-submitted content and visit the original posts.</p>
    <div className="row g-3 mb-4"><div className="col-md-8"><input aria-label="Search content" className="form-control" placeholder="Search by topic" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="col-md-4"><select aria-label="Platform" className="form-select" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">All platforms</option>{["LinkedIn","Facebook","YouTube"].map(p=><option key={p}>{p}</option>)}</select></div></div>
    {status?<p role="status">{status}</p>:!filtered.length?<p>No matching published content yet.</p>:<div className="row g-3">{filtered.map(p=><div className="col-md-4" key={p.id}><article className="card h-100 shadow-sm"><div className="card-body"><span className="text-primary small">{p.platform}</span><h2 className="h5 mt-2">{p.title}</h2><p className="small text-secondary">{p.clicks} outbound clicks (not verified views)</p><a className="btn btn-primary" href={"/api/distribution/click?id="+encodeURIComponent(p.id)} target="_blank" rel="noopener noreferrer">Open original post</a></div></article></div>)}</div>}
  </div>;
}
