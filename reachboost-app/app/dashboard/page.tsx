"use client";

import LinkedInConnection from "../components/LinkedInConnection";
import { useEffect, useState } from "react";

type Platform = "LinkedIn" | "Facebook" | "YouTube";
type Stats = { title: string; channel?: string; thumbnail?: string | null; tags?: string[]; subscribers?: number | null; views: number | null; likes: number | null; comments: number | null; checkedAt: string };
type Opportunity = { platform: string; audience: string; url: string };
type Discussion = { id: string; title: string; url: string; points: number; comments: number; date: string };
type Campaign = { id: string; platform: Platform; url: string; topic: string; audience: string; createdAt: string; baseline?: Stats; latest?: Stats; completed?: string[]; manual?: { reach: number; reactions: number; comments: number; checkedAt: string } };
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
  const [tab, setTab] = useState("Overview");
  const [distributionView, setDistributionView] = useState("Audience");
  const [platform, setPlatform] = useState<Platform | "">("");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [audience, setAudience] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [ready, setReady] = useState(false);
  const [results, setResults] = useState<Discussion[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [discoveryWarning, setDiscoveryWarning] = useState("");
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [publishToken, setPublishToken] = useState("");
  const [storageToken, setStorageToken] = useState("");
  const [campaignFilter,setCampaignFilter] = useState("All");
  async function syncCampaigns() {
    setBusy(true); setError("");
    try {
      const headers = {"Content-Type":"application/json",Authorization:"Bearer "+storageToken};
      for (const c of campaigns) {
        const response = await fetch("/api/campaigns",{method:"POST",headers,body:JSON.stringify({platform:c.platform,post_url:c.url,topic:c.topic,target_audience:c.audience})});
        if (!response.ok) throw Error("Campaign synchronization failed");
      }
      const response = await fetch("/api/campaigns",{headers,cache:"no-store"});
      if (!response.ok) throw Error("Campaign retrieval failed");
      const rows: {id:string;platform:Platform;post_url:string;topic:string;target_audience:string|null;created_at:string}[] = await response.json();
      setCampaigns(previous=>rows.map(row=>({...previous.find(c=>c.platform===row.platform && c.url===row.post_url),id:String(row.id),platform:row.platform,url:row.post_url,topic:row.topic,audience:row.target_audience||"",createdAt:row.created_at})));
      setSelected(""); setNotice("Campaigns synchronized with PostgreSQL.");
    } catch(e) {setError(e instanceof Error?e.message:"Synchronization failed");} finally {setBusy(false);}
  }
  const [consent, setConsent] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [commentary, setCommentary] = useState("");
  async function publish(campaign: Campaign) {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetch("/api/boost", {method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+(publishToken||storageToken)}, body:JSON.stringify({platform:campaign.platform,url:campaign.url,topic:campaign.topic,audience:campaign.audience,consent,promotion:{approved:consent,accountId,title:campaign.topic.slice(0,200),commentary}})});
      const data = await r.json(); if(!r.ok) throw Error(data.error || "Promotion failed");
      setNotice("Promotion status: "+data.promotion.status+" · Action "+data.promotion.id); setConsent(false); setPublishToken("");
    } catch(e) {setError(e instanceof Error ? e.message : "Promotion failed");} finally {setBusy(false);}
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = JSON.parse(
          localStorage.getItem("reachboost-campaigns-v1") || "[]"
        );
        if (!Array.isArray(saved)) {
          throw new Error("Invalid saved campaigns");
        }
        setCampaigns(saved);
        setReady(true);
      } catch {
        setError("Saved campaigns could not be loaded.");
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;

    try {
      localStorage.setItem(
        "reachboost-campaigns-v1",
        JSON.stringify(campaigns)
      );
    } catch {
      const timer = window.setTimeout(() => {
        setError("Browser storage unavailable; changes may not persist.");
      }, 0);

      return () => window.clearTimeout(timer);
    }
  }, [campaigns, ready]);

  async function discover(topic: string) {
    const response = await fetch("/api/discover?topic=" + encodeURIComponent(topic));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setResults(data.results);
    setOpportunities(data.opportunities || []);
    setDiscoveryWarning(data.warning || "");
    
  }

  async function boostCampaign(campaign: Campaign) {
    setSelected(campaign.id);
    setCommentary(campaign.topic+"\n\nWhat is your experience with this topic?");
    setTab("Distribution");
    setDistributionView("Audience");
    setConsent(false);
    setPublishToken("");
    setResults([]); setOpportunities([]); setDiscoveryWarning("");
    setError("");
    setNotice("");
    setBusy(true);

    try {
      await discover(campaign.topic);
      
    } catch (e) {
      setError(e instanceof Error ? e.message : "Boost failed.");
    } finally {
      setBusy(false);
    }
  }

  async function launch() {
    setError(""); setNotice(""); setResults([]); setOpportunities([]); setDiscoveryWarning("");
    const detected = detect(url);
    if (!detected || (platform && platform !== detected)) { setError("Enter a valid HTTPS URL matching your platform."); return; }
    if (detected !== "YouTube" && !content.trim()) { setError("Enter a content topic."); return; }
    if (detected === "YouTube" && !/^[A-Za-z0-9_-]{11}$/.test(videoId(url))) { setError("Enter a YouTube video URL."); return; }
    setBusy(true);
    try {
      let stats: Stats | undefined;
      if (detected === "YouTube") { try { stats = await fetchStats(url); } catch (e) { if (!content.trim()) throw e; setError("Video statistics unavailable; continuing with promotion planning."); } }
      const topic = content.trim() || stats?.tags?.slice(0, 2).join(" ").slice(0, 200) || stats?.title.slice(0, 200) || "";
      const response = await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+storageToken},body:JSON.stringify({platform:detected,post_url:url.trim(),topic,target_audience:audience.trim()})});
      const saved = await response.json();
      if (!response.ok) throw Error(saved.error || "Campaign storage failed");
      const campaign: Campaign = { id: String(saved.id), platform: detected, url: saved.post_url, topic:saved.topic, audience:saved.target_audience||"", createdAt:saved.created_at, baseline: stats, latest: stats };
      setCampaigns(previous => [campaign, ...previous.filter(c=>c.id!==campaign.id && !(c.platform===campaign.platform && c.url===campaign.url))]);
      setConsent(false);
      setSelected(campaign.id);
      setCommentary(topic+"\n\nWhat is your experience with this topic?");
      setTab("Distribution");
      setDistributionView("Audience");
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

  function toggleAction(id: string, action: string) {
    setCampaigns(previous => previous.map(c => c.id === id ? { ...c, completed: c.completed?.includes(action) ? c.completed.filter(a => a !== action) : [...(c.completed || []), action] } : c));
  }
  const current = campaigns.find(c => c.id === selected);
  const tracked = campaigns.filter(c => c.latest);
  const views = tracked.reduce((sum, c) => sum + (c.latest?.views ?? 0), 0);
  const engagements = tracked.reduce((sum, c) => sum + (c.latest?.likes ?? 0) + (c.latest?.comments ?? 0), 0);
  const manualEngagements = campaigns.reduce((sum,c)=>sum+(c.manual?.reactions??0)+(c.manual?.comments??0),0);
  return (
    <div className="rb-workspace d-flex flex-column flex-lg-row" style={{background:"#f6f5f1"}}>
      <aside className="p-3" style={{background:"#ffffff",minWidth:200}}>
        <div className="px-2 pt-2 pb-3"><div className="small text-secondary fw-semibold" style={{letterSpacing:"0.08em"}}>WORKSPACE</div><div className="small text-secondary mt-1">Organic growth</div></div>
        <nav className="d-flex flex-wrap flex-lg-column gap-2" aria-label="Workspace navigation">
          {[["Overview","grid"],["Campaigns","megaphone"],["Distribution","rocket-takeoff"],["Analytics","graph-up"],["Settings","gear"]].map(([name,icon])=><button key={name} type="button" aria-current={tab===name?"page":undefined} className="btn text-start" style={{background:tab===name?"#e8f1eb":"transparent"}} onClick={()=>{if(name==="Distribution"&&!current&&campaigns.length&&!busy){void boostCampaign(campaigns[0]);}else{setTab(name);}}}><i className={"bi bi-"+icon+" me-2"}/>{name==="Distribution"?"Smart Boost":name}</button>)}
          
        </nav>
      </aside>
      <div key={tab} className={"rb-main flex-grow-1 p-3 rb-"+tab.toLowerCase()} style={{minWidth:0}}>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-3">
        <div><div className="small text-secondary">WORKSPACE / {tab==="Distribution"?"SMART BOOST":tab.toUpperCase()}</div><h1 className="fw-bold mt-1 mb-1">{tab==="Overview"?"Overview":tab==="Distribution"?"Smart Boost":tab}</h1><p className="text-secondary mb-0">{tab==="Analytics"?"Compare measured campaign performance.":tab==="Distribution"?"Find relevant audiences and plan promotion.":tab==="Settings"?"Manage platform connections.":tab==="Campaigns"?"Manage and promote existing posts.":"Track, distribute and grow your content."}</p></div>
        {tab==="Overview"&&<button className="btn btn-primary" onClick={()=>setTab("Campaigns")}><i className="bi bi-plus-lg me-2"/>New campaign</button>}
      </div>
      {error && <div role="alert" className="alert alert-warning">{error}</div>}
      {notice && <div role="status" className="alert alert-info">{notice}</div>}
      {tab==="Analytics" && <>
      <div className="row g-3 mb-3">
        {[["Campaigns",campaigns.length,"megaphone"],["YouTube views",tracked.length?views:"—","eye"],["Engagements",tracked.length||campaigns.some(c=>c.manual)?engagements+manualEngagements:"—","heart"],["Distribution clicks","—","cursor"]].map(([label,value,icon])=><div className="col-6 col-xl-3" key={label}><div className="card border-0 shadow-sm h-100"><div className="card-body"><div className="d-flex justify-content-between text-secondary small">{label}<i className={"bi bi-"+icon} style={{color:"#176b54"}}/></div><h2 className="fw-bold mt-2 mb-0">{value}</h2></div></div></div>)}
      </div>
      {tab==="Analytics" && <div className="row g-3 mb-3">
        <div className="col-xl-8"><div className="card border-0 shadow-sm h-100"><div className="card-body p-3">
        <div className="d-flex justify-content-between align-items-start"><div><h5 className="fw-bold mb-1">Audience growth</h5><p className="small text-secondary mb-2">YouTube views · first vs latest measurement</p></div><span className="small text-secondary"><i className="bi bi-circle-fill me-1" style={{color:"#176b54",fontSize:8}}/>Tracked views</span></div>
        {(()=>{const measured=tracked.filter(c=>c.baseline?.views!=null&&c.latest?.views!=null&&c.baseline.checkedAt!==c.latest.checkedAt);const first=measured.reduce((n,c)=>n+(c.baseline?.views??0),0);const last=measured.reduce((n,c)=>n+(c.latest?.views??0),0);const delta=last-first;const max=Math.max(1,first,last)*1.2;const y=(v:number)=>105-85*v/max;return <><div className="d-flex align-items-center gap-3"><span className="fs-3 fw-bold">{views.toLocaleString()}</span>{measured.length>0&&<span className={"small fw-semibold "+(delta>0?"text-success":delta<0?"text-danger":"text-secondary")}>{delta>0?"+":""}{delta} views</span>}</div>{measured.length?<svg viewBox="0 0 600 125" role="img" aria-label={"First measurement "+first+" views, latest "+last+" views"} style={{width:"100%",height:70}} preserveAspectRatio="none"><defs><linearGradient id="rb-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#176b54" stopOpacity=".20"/><stop offset="100%" stopColor="#176b54" stopOpacity="0"/></linearGradient></defs>{[20,48,76,105].map(v=><line key={v} x1="28" x2="575" y1={v} y2={v} stroke="#e5e7eb" strokeDasharray="4 4"/>)}<path d={`M28 105 L28 ${y(first)} L575 ${y(last)} L575 105 Z`} fill="url(#rb-area)"/><path d={`M28 ${y(first)} L575 ${y(last)}`} fill="none" stroke="#176b54" strokeWidth="3" vectorEffect="non-scaling-stroke"/><circle cx="28" cy={y(first)} r="4" fill="#176b54"/><circle cx="575" cy={y(last)} r="4" fill="#176b54"/></svg>:<div className="rounded text-center py-3 my-2" style={{background:"#eef4ee"}}><i className="bi bi-graph-up fs-4" style={{color:"#176b54"}}/><div className="small text-secondary">Collect another measurement to see growth.</div></div>}{measured.length>0&&<div className="d-flex justify-content-between small text-secondary"><span>First · {first}</span><span>Latest · {last}</span></div>}<div className="d-flex justify-content-between align-items-center mt-1"><small className="text-secondary">{measured.length?"Two-point comparison, not daily history":"Historical data not available yet"}</small><button className="btn btn-sm btn-outline-primary" disabled={busy||!tracked.length} onClick={()=>{if(tracked[0])void refresh(tracked[0]);}}><i className="bi bi-arrow-clockwise me-1"/>Refresh latest campaign</button></div></>})()}
        </div></div></div>
        <div className="col-xl-4"><div className="card border-0 shadow-sm h-100"><div className="card-body p-3"><h5 className="fw-bold mb-2">Platform performance</h5>{platforms.map(p=><div className="d-flex align-items-center gap-2 border-bottom py-2" key={p}><i className={"bi bi-"+p.toLowerCase()+" fs-4"} style={{color:p==="YouTube"?"#dc2626":"#0866ff"}}/><span>{p}</span><span className="ms-auto small text-secondary">{p==="YouTube"?(tracked.length?views+" views":"No data"):"Manual tracking"}</span></div>)}</div></div></div>
      </div>}</>}
      {tab==="Settings" && <><div className="card mb-3"><div className="card-body"><h5>Workspace access</h5><p className="small text-secondary">Enter your private token for this session.</p><input type="password" aria-label="Workspace admin token" autoComplete="off" className="form-control mb-2" value={storageToken} onChange={e=>setStorageToken(e.target.value)}/><button className="btn btn-primary me-2" disabled={busy||!storageToken} onClick={()=>void syncCampaigns()}>Sync saved campaigns</button><button className="btn btn-outline-secondary" onClick={()=>setTab("Campaigns")}>Back to campaigns</button></div></div><LinkedInConnection/><div className="row g-3">{platforms.map(p=><div className="col-md-4" key={p}><div className="card h-100"><div className="card-body"><i className={"bi bi-"+p.toLowerCase()+" rb-platform-icon"} style={{color:p==="YouTube"?"#dc2626":"#0866ff"}}/><h5 className="mt-3">{p}</h5><span className="rb-status">{p==="YouTube"?"Server API configuration":"Authorization pending"}</span><p className="small text-secondary mt-3 mb-0">{p==="YouTube"?"Refresh a campaign to verify API access.":"Manual tracking is available until analytics integration is approved."}</p></div></div></div>)}</div><div className="card mt-3"><div className="card-body"><h5><i className="bi bi-shield-lock me-2"/>Security</h5><p className="text-secondary small mb-0">Manage credentials privately in server environment variables. Never share API keys or tokens.</p></div></div></>}
      {tab==="Distribution" && <div className="card border-0 shadow-sm mb-3"><div className="card-body"><label htmlFor="distribution-campaign" className="form-label">Choose a campaign</label><select id="distribution-campaign" className="form-select" disabled={busy} value={selected} onChange={e=>{const campaign=campaigns.find(c=>c.id===e.target.value);if(campaign){void boostCampaign(campaign);}else{setSelected("");setResults([]); setOpportunities([]); setDiscoveryWarning("");setConsent(false);setPublishToken("");}}}><option value="">Select campaign</option>{campaigns.map(c=><option key={c.id} value={c.id}>{c.topic} · {c.platform}</option>)}</select></div></div>}
      {tab==="Campaigns" && <div className="rb-create card"><div className="card-body">
        <form onSubmit={e=>{e.preventDefault();void launch();}}>
          <div className="rb-quick-form">
            <div><label htmlFor="post-url" className="form-label fw-semibold">Content link</label><div className="input-group"><span className="input-group-text bg-white"><i className={platform?"bi bi-"+platform.toLowerCase():"bi bi-link-45deg"}/></span><input id="post-url" type="url" required className="form-control" placeholder="https://..." value={url} onChange={e=>{setUrl(e.target.value);setPlatform(detect(e.target.value)||"");}}/></div></div>
            <div><label htmlFor="topic" className="form-label fw-semibold">Topic {platform==="YouTube"&&<span className="fw-normal text-secondary">(optional)</span>}</label><input id="topic" required={platform!=="YouTube"} maxLength={200} className="form-control" placeholder={platform==="YouTube"?"Read from the video":"Content topic"} value={content} onChange={e=>setContent(e.target.value)}/></div>
            <div><label htmlFor="audience" className="form-label fw-semibold">Audience <span className="fw-normal text-secondary">(optional)</span></label><input id="audience" className="form-control" placeholder="e.g. Software developers" value={audience} onChange={e=>setAudience(e.target.value)}/></div>
            {storageToken?<button disabled={busy||!ready||!platform} className="btn btn-primary rb-create-submit">{busy?"Working…":"Create campaign"}</button>:<button type="button" className="btn btn-primary rb-create-submit" onClick={()=>setTab("Settings")}>Set up access</button>}
          </div><div className="d-flex justify-content-between flex-wrap gap-2 mt-2 small text-secondary"><span>{platform?platform+" link detected.":"Supports YouTube, LinkedIn and Facebook."}</span><span>Nothing is posted publicly without your approval.</span></div>
        </form></div></div>}
      {tab==="Distribution" && !current && <div className="card rb-empty"><div className="card-body text-center py-4"><i className="bi bi-rocket-takeoff fs-2 text-primary"/><h5 className="mt-3">Start growing your content</h5><p className="text-secondary">Select an existing campaign to discover relevant audiences and promotion opportunities.</p>{!campaigns.length&&<button className="btn btn-primary" onClick={()=>setTab("Campaigns")}>Create campaign</button>}</div></div>}
      {tab==="Distribution" && current && <div className="rb-boost-strip mb-2"><div><span className="small text-secondary">Views / reach</span><strong>{current.latest?.views??current.manual?.reach??"—"}</strong></div><div><span className="small text-secondary">New views</span><strong>{current.latest?.views!=null&&current.baseline?.views!=null?current.latest.views-current.baseline.views:"—"}</strong></div><div><span className="small text-secondary">Actions completed</span><strong>{current.completed?.length??0}/6</strong></div></div>}
      {tab==="Distribution" && current && <div className="rb-boost-tabs d-flex flex-wrap gap-2 mb-2" aria-label="Boost sections">{["Audience","Promotion","Video stats"].filter(v=>v!=="Video stats"||current.latest).map((v,i)=><button key={v} className={"btn "+(distributionView===v?"btn-primary":"btn-outline-secondary")} aria-pressed={distributionView===v} onClick={()=>setDistributionView(v)}>{i+1}. {v==="Video stats"?"Measure":v}</button>)}</div>}
      {tab==="Distribution" && current && distributionView==="Promotion" && <div id="distribution-engine" className="card border-0 shadow-sm mb-4"><div className="card-body p-4">
        <h4>Smart Distribution Engine</h4>
        <div className="border rounded p-3 mb-3"><h5>Start automatic LinkedIn promotion</h5><p>Approve this exact message for one public LinkedIn post. The background worker will execute it.</p><label className="form-label">Connected LinkedIn account ID<input className="form-control" value={accountId} onChange={e=>{setAccountId(e.target.value);setConsent(false);}} /></label><label className="form-label d-block">Post commentary<textarea className="form-control" rows={4} maxLength={3000} value={commentary} onChange={e=>{setCommentary(e.target.value);setConsent(false);}} /></label><p className="small text-break">Link: {current.url}</p><label className="d-block mb-2"><input type="checkbox" className="form-check-input me-2" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I authorize this exact public LinkedIn promotion and have permission to share this content.</label><input type="password" autoComplete="off" aria-label="Admin token" placeholder="Admin token" className="form-control mb-2" value={publishToken} onChange={e=>setPublishToken(e.target.value)}/><button className="btn btn-primary me-2" disabled={busy || !consent || !(publishToken||storageToken) || !accountId.trim() || !commentary.trim()} onClick={()=>void publish(current)}>Start Smart Boost</button><a href="/discover" className="btn btn-outline-primary">Explore content</a></div>
        <p className="text-muted">Find real audiences for your {current.platform} content. Search links are opportunities to investigate, not verified placements.</p>
        <div className="row g-3">
          {[
            ["Reddit communities", "https://www.reddit.com/search/?q=", "Find topic discussions and check self-promotion rules."],
            ["LinkedIn discussions", "https://www.linkedin.com/search/results/content/?keywords=", "Find professional conversations and contribute relevant insights."],
            ["Facebook groups", "https://www.facebook.com/search/groups/?q=", "Find relevant groups that permit sharing."],
            ["YouTube related content", "https://www.youtube.com/results?search_query=", "Research related videos and audience questions."],
            ["DEV Community", "https://dev.to/search?q=", "Find developer articles and potential tutorial topics."],
            ["Google community search", "https://www.google.com/search?q=", "Find independent forums and communities."]
          ].map(([name, base, description]) => <div className="col-md-6" key={name}><div className="border rounded p-3 h-100"><h5>{name}</h5><p className="small">{description}</p><a className="btn btn-outline-primary btn-sm" href={base + encodeURIComponent(current.topic + (current.audience ? " " + current.audience : ""))} target="_blank" rel="noreferrer">Find opportunities</a></div></div>)}
        </div>
        <h5 className="mt-4">Cross-platform sharing</h5>
        <p className="small text-muted">Open a share dialog, review the content and publish yourself only where appropriate.</p>
        <div className="d-flex flex-wrap gap-2">
          <a className="btn btn-outline-primary" target="_blank" rel="noreferrer" href={"https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(current.url)}>Share on LinkedIn</a>
          <a className="btn btn-outline-primary" target="_blank" rel="noreferrer" href={"https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(current.url)}>Share on Facebook</a>
          <button className="btn btn-outline-secondary" onClick={async () => { try { await navigator.clipboard.writeText(current.url); setNotice("Link copied."); } catch { setError("Clipboard unavailable."); } }}>Copy original link</button>
        </div>
        <h5 className="mt-4">Promotion checklist</h5>
        {["Identify a relevant community", "Review community rules", "Prepare a useful original contribution", "Share where permitted", "Respond to genuine comments", "Measure results after 48 hours"].map(action => <label className="d-block mb-2" key={action}><input className="form-check-input me-2" type="checkbox" checked={current.completed?.includes(action) || false} onChange={() => toggleAction(current.id, action)} />{action}</label>)}
        <p className="small text-muted">{current.completed?.length || 0} of 6 actions completed. No engagement is generated automatically.</p>
        {current.platform !== "YouTube" && <form className="border-top pt-3" key={current.id} onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); const manual = { reach: Number(data.get("reach")), reactions: Number(data.get("reactions")), comments: Number(data.get("comments")), checkedAt: new Date().toISOString() }; setCampaigns(previous => previous.map(c => c.id === current.id ? { ...c, manual } : c)); }}>
          <h5>Manual performance tracking</h5><p className="small text-muted">Enter numbers from your platform analytics until API access is available.</p>
          <div className="row g-2">{[["reach","Reach or impressions"],["reactions","Reactions"],["comments","Comments"]].map(([name,label]) => <div className="col-md-4" key={name}><label className="form-label" htmlFor={"manual-"+name}>{label}</label><input id={"manual-"+name} name={name} type="number" min="0" step="1" required className="form-control" defaultValue={current.manual?.[name as "reach" | "reactions" | "comments"]} /></div>)}</div>
          <button className="btn btn-outline-primary mt-2">Save measurement</button>{current.manual && <p className="small mt-2">Last saved: {new Date(current.manual.checkedAt).toLocaleString()} · {current.manual.reach} reach/impressions · {current.manual.reactions} reactions · {current.manual.comments} comments</p>}
        </form>}
      </div></div>}
      {tab==="Distribution" && distributionView==="Video stats" && current?.latest && <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4">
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
      {tab==="Distribution" && current && distributionView==="Audience" && <div className="rb-audience-grid">
        <section className="card rb-channels"><div className="card-body"><h5>Find your audience</h5><p className="small text-secondary">Open a channel to find relevant communities. These are search links, not verified placements.</p>
          {opportunities.map(o=><a key={o.platform} href={o.url} target="_blank" rel="noreferrer" className="rb-channel"><span className="rb-channel-icon"><i className={"bi bi-"+(({"Reddit":"reddit","LinkedIn":"linkedin","Facebook":"facebook","YouTube":"youtube","DEV Community":"code-slash","Hacker News":"chat-square-text"} as Record<string,string>)[o.platform]||"globe")}/></span><span className="flex-grow-1"><strong>{o.platform}</strong><small>{o.audience}</small></span><i className="bi bi-box-arrow-up-right"/></a>)}
          {busy&&<p className="small text-secondary" role="status">Finding opportunities…</p>}
          <button className="btn btn-primary w-100 mt-3" onClick={()=>setDistributionView("Promotion")}>Next: promotion <i className="bi bi-arrow-right"/></button>
        </div></section>
        <section className="card rb-live"><div className="card-body"><div className="d-flex align-items-center justify-content-between gap-2 mb-2"><h5 className="mb-0">Recent discussions <span className="rb-status">{results.length}</span></h5><button className="btn btn-sm btn-outline-primary" disabled={busy} onClick={()=>void boostCampaign(current)}><i className="bi bi-arrow-clockwise me-1"/>Refresh</button></div><p className="small text-secondary">Hacker News · last 90 days · ranked by activity. Review rules before sharing.</p>
          {discoveryWarning&&<p className="small text-warning-emphasis" role="status">{discoveryWarning}</p>}
          {busy&&<p role="status" className="small">Searching…</p>}
          {!busy&&!results.length&&<p className="small text-secondary">No recent matching discussions. Try the channel searches instead.</p>}
          {results.map(r=><a className="rb-result" key={r.id} href={r.url} target="_blank" rel="noreferrer"><span><strong>{r.title}</strong><small>{r.comments} comments · {r.points} points · {r.date.slice(0,10)}</small></span><i className="bi bi-arrow-up-right"/></a>)}
        </div></section>
      </div>}
      {tab==="Overview" && <><div className="rb-overview-grid"><section className="card"><div className="card-body p-3"><h5>Smart Boost activity</h5>{campaigns[0]?<><div className="d-flex align-items-center gap-3 my-2"><div className="rb-content-thumb rb-overview-thumb" style={campaigns[0].latest?.thumbnail?{backgroundImage:"url("+JSON.stringify(campaigns[0].latest.thumbnail)+")"}:undefined}>{!campaigns[0].latest?.thumbnail&&<i className={"bi bi-"+campaigns[0].platform.toLowerCase()}/>}</div><div><div className="fw-semibold">{campaigns[0].topic}</div><small className="text-secondary">{campaigns[0].platform} · Latest campaign</small></div></div>{[["Content intelligence","search","Video metadata available when measured"],["Audience discovery","people","Find relevant public discussions"],["Authorized distribution","send","Requires approved LinkedIn promotion"],["Performance monitoring","activity","Collect actual platform measurements"],["Growth optimization","graph-up-arrow","Not implemented yet"]].map(([label,icon,description])=><div className="rb-stage" key={label}><i className={"bi bi-"+icon}/><div><div className="fw-semibold small">{label}</div><small className="text-secondary">{description}</small></div></div>)}<button className="btn btn-primary mt-2" disabled={busy} onClick={()=>void boostCampaign(campaigns[0])}>Open Smart Boost <i className="bi bi-arrow-right ms-1"/></button><p className="small text-secondary mt-2 mb-0">Stage descriptions, not verified execution status.</p></>:<p className="text-secondary">Create a campaign to begin.</p>}</div></section><section className="card"><div className="card-body p-3"><div className="d-flex justify-content-between align-items-center"><h5 className="mb-0">Results so far</h5><button className="btn btn-link btn-sm" disabled={busy||!tracked.length} onClick={()=>{if(tracked[0])void refresh(tracked[0]);}}>Refresh latest</button></div><div className="text-secondary small mt-3">YouTube views</div><div className="rb-result-number">{tracked.some(c=>c.latest?.views!=null)?views.toLocaleString():"—"}</div><small className="text-secondary">Latest available readings</small>{[["YouTube likes",tracked.some(c=>c.latest?.likes!=null)?tracked.reduce((n,c)=>n+(c.latest?.likes??0),0):"—"],["YouTube comments",tracked.some(c=>c.latest?.comments!=null)?tracked.reduce((n,c)=>n+(c.latest?.comments??0),0):"—"],["Campaigns measured",campaigns.filter(c=>c.latest?.views!=null||c.manual?.reach!=null).length+" of "+campaigns.length],["Distribution clicks","—"]].map(([label,value])=><div className="rb-result-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></section></div><section className="card"><div className="card-body p-3"><div className="d-flex justify-content-between align-items-center"><h5>Other campaigns</h5><button className="btn btn-link btn-sm" onClick={()=>setTab("Campaigns")}>Open campaigns</button></div>{campaigns.slice(1).map(c=><div key={c.id} className="rb-result-row"><i className={"bi bi-"+c.platform.toLowerCase()}/><div className="flex-grow-1"><div className="fw-semibold">{c.topic}</div><small>{c.platform}</small></div><span>{c.latest?.views??c.manual?.reach??"—"}</span><button className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={()=>void boostCampaign(c)}>Smart Boost</button></div>)}{campaigns.length<=1&&<p className="small text-secondary mb-0">No other campaigns yet.</p>}</div></section></>}
      {tab==="Campaigns" && <div className="rb-campaign-list"><div className="rb-list-toolbar"><h5 className="mb-0">Your campaigns <span className="text-secondary fw-normal">{campaigns.length}</span></h5><div className="d-flex gap-1 flex-wrap">{["All",...platforms].map(p=><button key={p} aria-pressed={campaignFilter===p} className={"btn btn-sm "+(campaignFilter===p?"rb-filter-active":"btn-light")} onClick={()=>setCampaignFilter(p)}>{p}</button>)}</div><button className="btn btn-sm btn-outline-secondary ms-auto" disabled={busy||!storageToken} onClick={()=>void syncCampaigns()}><i className="bi bi-arrow-repeat me-1"/>Sync</button></div>
        {campaigns.filter(c=>campaignFilter==="All"||c.platform===campaignFilter).map(c=><article key={c.id} className="rb-campaign-tile"><div className={"rb-content-thumb rb-thumb-"+c.platform.toLowerCase()} style={c.latest?.thumbnail?{backgroundImage:"url("+JSON.stringify(c.latest.thumbnail)+")"}:undefined}>{!c.latest?.thumbnail&&<i className={"bi bi-"+c.platform.toLowerCase()}/>}</div><div className="rb-campaign-info"><div className="fw-semibold text-break">{c.topic}</div><small className="text-secondary">{c.platform}{c.audience?" · For "+c.audience:""} · Added {new Date(c.createdAt).toLocaleDateString("en-GB")}</small><div className="rb-progress-segments" aria-label={(c.completed?.length??0)+" of 6 checklist steps completed"}>{Array.from({length:6},(_,i)=><span key={i} className={i<(c.completed?.length??0)?"done":""}/>)}</div><small className="text-secondary">{c.completed?.length??0} of 6 checklist steps done</small></div><div className="rb-metrics-wrap"><div className="rb-tile-metrics">{[[c.platform==="YouTube"?"Views":"Reach",c.latest?.views??c.manual?.reach,c.baseline?.views],[c.platform==="YouTube"?"Likes":"Reactions",c.latest?.likes??c.manual?.reactions,c.baseline?.likes],["Comments",c.latest?.comments??c.manual?.comments,c.baseline?.comments]].map(([label,value,baseline])=><div key={String(label)}><small>{label}</small><strong>{typeof value==="number"?value.toLocaleString():"—"} {typeof value==="number"&&typeof baseline==="number"&&value!==baseline&&<span className="rb-delta">{value>baseline?"+":""}{value-baseline}</span>}</strong></div>)}</div><small className="text-secondary">{c.latest?.checkedAt||c.manual?.checkedAt?"Checked "+new Date(c.latest?.checkedAt||c.manual?.checkedAt||"").toLocaleDateString("en-GB"):"No measurements yet"}</small></div><div className="rb-tile-actions"><button className="btn btn-primary" disabled={busy} onClick={()=>void boostCampaign(c)}><i className="bi bi-rocket-takeoff me-2"/>Smart Boost</button>{c.platform==="YouTube"&&<button className="btn btn-outline-secondary" disabled={busy} onClick={()=>void refresh(c)} aria-label="Refresh statistics"><i className="bi bi-arrow-clockwise"/></button>}</div></article>)}
        {!campaigns.filter(c=>campaignFilter==="All"||c.platform===campaignFilter).length&&<p className="text-secondary py-3">No campaigns in this view.</p>}</div>}
      {tab==="Analytics" && <div className="rb-recent card border-0 shadow-sm"><div className="card-body p-3">
        <div className="d-flex align-items-center justify-content-between mb-2"><h5 className="fw-bold mb-0">Campaigns</h5></div>
        {!campaigns.length ? <p className="text-muted text-center py-3 mb-0">No campaigns yet.</p> : <div className="table-responsive rb-table"><table className="table table-sm align-middle mb-0"><thead className="table-light"><tr className="small text-secondary"><th scope="col">Campaign</th><th scope="col">Views / reach</th><th scope="col">Engagements</th><th scope="col">Growth</th><th scope="col" className="text-end">Actions</th></tr></thead><tbody>
        {(tab==="Overview"?campaigns.slice(0,2):campaigns).map(c=>{const reach=c.latest?.views??c.manual?.reach;const engagement=c.latest?.likes!=null&&c.latest?.comments!=null?c.latest.likes+c.latest.comments:c.manual?c.manual.reactions+c.manual.comments:null;const growth=c.latest?.views!=null&&c.baseline?.views!=null?c.latest.views-c.baseline.views:null;return <tr key={c.id}><td style={{maxWidth:320}}><div className="d-flex align-items-center gap-2"><span className="rounded d-inline-flex align-items-center justify-content-center flex-shrink-0" style={{width:34,height:34,background:c.platform==="YouTube"?"#fef2f2":"#eff6ff",color:c.platform==="YouTube"?"#dc2626":"#0866ff"}}><i className={"bi bi-"+c.platform.toLowerCase()}/></span><div style={{minWidth:0}}><div className="fw-semibold small text-break" title={c.topic}>{c.topic}</div><small className="text-secondary">{c.platform}</small></div></div></td><td className="small">{reach?.toLocaleString()??"—"}</td><td className="small">{engagement?.toLocaleString()??"—"}</td><td className={"small "+(growth!=null&&growth>0?"text-success":growth!=null&&growth<0?"text-danger":"text-secondary")}>{growth==null?"—":(growth>0?"+":"")+growth.toLocaleString()}</td><td className="text-end text-nowrap"><a className="btn btn-sm btn-outline-secondary me-1" href={c.url} target="_blank" rel="noreferrer" title="Open original post" aria-label={"Open original post: "+c.topic}><i className="bi bi-box-arrow-up-right"/></a>{c.platform==="YouTube"&&<button disabled={busy} className="btn btn-sm btn-outline-secondary me-1" title="Refresh statistics" aria-label={"Refresh statistics: "+c.topic} onClick={()=>void refresh(c)}><i className="bi bi-arrow-clockwise"/></button>}<button disabled={busy} className="btn btn-sm btn-outline-primary" onClick={()=>void boostCampaign(c)}><i className="bi bi-rocket-takeoff me-1"/>Boost</button></td></tr>})}
        </tbody></table></div>}
      </div></div>}
      </div>
      <style jsx global>{`
        .rb-workspace {background:#f6f5f1!important;color:#252c28;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}
        .rb-workspace>aside {background:#ffffff!important;min-width:200px;border-right:1px solid #e4e5de;}
        .rb-sidebar-label {display:flex;align-items:center;gap:10px;margin:4px 0 24px;font-size:13px;}
        .rb-sidebar-label small {display:block;color:#737c74;font-size:11px;}
        .rb-brand-icon {background:#176b54;color:white;border-radius:10px;padding:9px;font-size:18px;}
        .rb-workspace nav .btn {border:0;border-radius:9px;padding:10px 12px;font-size:14px;}
        .rb-workspace nav .btn:hover {background:#edf2ed!important;}
        .rb-workspace nav .btn[aria-current=page] {background:#e8f1eb!important;color:#14543f!important;font-weight:650;}
        .rb-main h1 {font-size:1.85rem;letter-spacing:-.045em;}
        .rb-main h5 {font-size:1rem;font-weight:650;letter-spacing:-.015em;}
        .rb-main .btn {border-radius:8px;font-size:.85rem;}
        .rb-main .btn-primary {background:#176b54;border-color:#176b54;}
        .rb-main .form-control,.rb-main .form-select {border-color:#dcded6;border-radius:8px;font-size:.9rem;}
        .rb-main .card {border:1px solid #e4e5de!important;box-shadow:0 2px 8px #17243b08!important;}
        .rb-main .table th {font-size:.72rem;font-weight:600;white-space:normal;color:#68736b;background:#f7f7f3;}
        .rb-main .table td {border-color:#eeeee8;}
        .rb-main .rb-hero {background:#e8efe7;color:#243d30;border:1px solid #d8e3d7!important;}
        .rb-hero p,.rb-eyebrow {color:#526b5a;}
        .rb-eyebrow {letter-spacing:.12em;font-size:10px;}
        .rb-platform-icon {font-size:2rem;}
        .rb-status {display:inline-block;background:#eef0e9;color:#475569;border-radius:6px;padding:4px 8px;font-size:11px;}
        .rb-main .rb-boost-summary {border-left:3px solid #176b54!important;}
        .rb-boost-strip {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;}
        .rb-boost-strip>div {background:white;border:1px solid #e4e5de;border-radius:10px;padding:10px 14px;}
        .rb-boost-strip strong {display:block;font-size:1.35rem;}
        .rb-audience-grid {display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start;}
        .rb-channel,.rb-result {display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #eeeee8;text-decoration:none;color:#252c28;font-size:13px;}
        .rb-channel:hover,.rb-result:hover {color:#176b54;}
        .rb-channel small,.rb-result small {display:block;color:#68736b;font-size:11px;}
        .rb-channel-icon {display:grid;place-items:center;width:30px;height:30px;border-radius:8px;background:#e8f1eb;color:#176b54;flex-shrink:0;}
        .rb-result {justify-content:space-between;}
        @media(max-width:767px){.rb-audience-grid{grid-template-columns:1fr;}}
        .rb-main .btn-outline-primary {--bs-btn-color:#176b54;--bs-btn-border-color:#a9c5b5;--bs-btn-hover-bg:#176b54;--bs-btn-hover-border-color:#176b54;--bs-btn-active-bg:#176b54;--bs-btn-active-border-color:#176b54;}
        .rb-main .btn-link,.rb-main .text-primary {color:#176b54!important;}
        .rb-main .btn-primary:hover {background:#12533f;border-color:#12533f;}
        .rb-main .form-control:focus,.rb-main .form-select:focus {border-color:#83ac96;box-shadow:0 0 0 3px #176b541a;}
        .rb-channel-icon:has(.bi-reddit),.rb-channel-icon:has(.bi-chat-square-text) {color:#c34c19;background:#fff1e8;}
        .rb-channel-icon:has(.bi-linkedin),.rb-channel-icon:has(.bi-facebook) {color:#0866c2;background:#edf4fb;}
        .rb-channel-icon:has(.bi-youtube) {color:#dc2626;background:#fff0f0;}
        .rb-channels .card-body>p {margin-bottom:6px;}
        .rb-channel {padding:6px 0;}
        .rb-channel-icon {width:26px;height:26px;}
        .rb-main .rb-empty {border-style:dashed!important;}
        .rb-main .card {border-radius:12px;}
        .rb-main .card-body {padding:1rem;}
        .rb-main .alert {padding:.5rem .75rem;margin-bottom:.5rem;}
        .rb-launch-head {background:#153f35;color:#fff;padding:20px;border-radius:12px;}
        .rb-launch-head small {color:#c5ded3!important;}
        .rb-campaign-list {min-width:0;overflow:auto;align-self:start;}
        .rb-campaign-tile {background:white;border:1px solid #e0e7e1;border-radius:14px;padding:18px;margin-bottom:12px;box-shadow:0 3px 12px #153f3509;}
        .rb-tile-metrics {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#f5f7f4;border-radius:10px;padding:12px;gap:8px;}
        .rb-tile-metrics small {display:block;color:#68766e;font-size:.75rem;}
        .rb-tile-metrics strong {display:block;font-size:1.4rem;letter-spacing:-.04em;}
        .rb-quick-form {display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr) auto;gap:14px;align-items:end;}
        .rb-quick-form .form-control {margin-bottom:0!important;height:42px;}
        .rb-create-submit {height:42px;white-space:nowrap;}
        .rb-list-toolbar {display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin:4px 0 14px;}
        .rb-filter-active {background:#e0eee5!important;color:#17634d!important;}
        .rb-campaign-tile {display:grid;grid-template-columns:minmax(110px, .8fr) minmax(180px,1.65fr) minmax(210px,1.5fr) auto;gap:20px;align-items:center;}
        .rb-content-thumb {height:106px;border-radius:9px;background:#edf1ed center/cover;display:grid;place-items:center;font-size:2rem;color:#0866ff;}
        .rb-thumb-youtube {color:#dc2626;background-color:#f8eeee;}
        .rb-tile-metrics {background:transparent;padding:0;gap:12px;}
        .rb-delta {font-size:.72rem;color:#17634d;letter-spacing:0;}
        .rb-tile-actions {display:flex;gap:8px;white-space:nowrap;}
        .rb-progress-segments {display:flex;gap:3px;margin:10px 0 4px;}
        .rb-progress-segments span {width:15px;height:5px;background:#e1e5e1;border-radius:3px;}
        .rb-progress-segments .done {background:#17634d;}
        @media(max-width:1200px){.rb-campaign-tile {grid-template-columns:100px minmax(0,1fr) minmax(180px,1fr);gap:12px;}.rb-tile-actions {grid-column:2/-1;justify-content:flex-end;}}
        @media(max-width:767px){.rb-quick-form,.rb-campaign-tile {grid-template-columns:1fr;}.rb-tile-actions {grid-column:auto;}.rb-content-thumb {height:130px;}}
        .rb-overview-grid {display:grid;grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);gap:14px;margin-bottom:12px;}
        .rb-overview-thumb {width:110px;height:62px;flex-shrink:0;}
        .rb-stage {display:flex;gap:12px;align-items:center;padding:5px 8px;border-bottom:1px solid #edf0ed;}
        .rb-stage>i {color:#17634d;font-size:1.1rem;}
        .rb-result-number {font-size:2.8rem;font-weight:750;letter-spacing:-.05em;}
        .rb-result-row {display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #edf0ed;font-size:.85rem;}
        .rb-result-row span {color:#65736b;}
        @media(max-width:767px){.rb-overview-grid {grid-template-columns:1fr;}}
        .rb-create-icon {display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:#e5f0e9;color:#17634d;font-size:1.25rem;}
        .rb-platform-pill {border:1px solid #e1e5e2;border-radius:20px;padding:3px 9px;font-size:.75rem;color:#66736d;}
        .rb-platform-selected {background:#e5f0e9;border-color:#83b29e;color:#17634d;font-weight:600;}
        .rb-auth-panel {background:#f5f7f5;border:1px solid #e4e9e5;border-radius:10px;padding:10px 12px;}
        .rb-create .input-group .form-control {margin-bottom:0!important;}
        .rb-create .form-label {font-size:.875rem;margin-bottom:.25rem;}
        .rb-create .form-control {margin-bottom:.65rem!important;}
        .rb-create .card-body {padding:1rem!important;}
        @media (min-width: 992px) and (min-height: 650px) {
          body:has(.rb-workspace) {height:100dvh;overflow:hidden;}
          body:has(.rb-workspace)>main {min-height:0;flex:1 1 0;overflow:hidden;}
          .rb-workspace {height:100%;min-height:0;overflow:hidden;}
          .rb-workspace>aside {overflow-y:auto;}
          .rb-main {height:100%;min-height:0;overflow:auto;display:flex;flex-direction:column;padding:18px!important;}
          .rb-main> :not(.rb-recent):not(.rb-discussions):not(.rb-audience-grid) {flex-shrink:0;}
          .rb-audience-grid {min-height:0;flex:1 1 auto;overflow:auto;}
          .rb-distribution>.card:first-of-type {margin-bottom:8px!important;}
          .rb-distribution>div:first-child {margin-bottom:8px!important;}
          .rb-main .row {--bs-gutter-y:.5rem;}
          .rb-main .card-body {padding:12px!important;}
          .rb-recent,.rb-discussions {min-height:100px;flex:0 1 auto;overflow:auto;}
          .rb-main .table td {padding-top:.35rem;padding-bottom:.35rem;}
          .rb-campaigns {display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr);gap:20px;align-content:start;align-items:start;}
          .rb-campaigns> :not(.rb-create):not(.rb-recent):not(.rb-campaign-list) {grid-column:1/-1;margin-bottom:0!important;}
          .rb-campaigns>.rb-create,.rb-campaigns>.rb-recent {min-height:0;overflow:auto;}
          .rb-campaigns .rb-create .d-flex {gap:.4rem!important;}
        }
        @media (max-width:1199px) and (min-width:992px) {.rb-campaigns {grid-template-columns:minmax(260px,1fr) minmax(0,1fr);}}
        .rb-overview {overflow-y:auto;scroll-padding-top:16px;}
        .rb-overview .rb-overview-grid {flex-shrink:0;}
        .rb-overview .rb-stage small {font-size:.75rem;line-height:1.2;display:block;}
        .rb-overview .rb-stage .fw-semibold {line-height:1.3;}
        .rb-overview .rb-result-number {font-size:2.4rem;line-height:1.15;}
        .rb-overview .rb-overview-grid .card-body {padding:12px!important;}
        @media (max-width:991px) {.rb-create {margin-bottom:1rem;} .rb-main h1 {font-size:1.65rem;}}
      `}</style>
    </div>
  );
}
