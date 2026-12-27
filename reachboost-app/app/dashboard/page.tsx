"use client";

import AcquisitionPanel from "../components/AcquisitionPanel";
import ContentList from "../components/ContentList";
import ChannelConnections from "../components/ChannelConnections";
import SetupChecklist from "../components/SetupChecklist";
import YouTubeOptimizer from "../components/YouTubeOptimizer";
import YouTubeUpdate from "../components/YouTubeUpdate";
import LinkedInConnection from "../components/LinkedInConnection";
import { detectPlatform as detect, type ContentPlatform as Platform } from "../lib/content-url";
import { useEffect, useState, type ReactNode } from "react";

function Fold({title,children,initial=true,summary,className=""}:{title:string;children:ReactNode;initial?:boolean;summary?:ReactNode;className?:string}){const [open,setOpen]=useState(initial);return <section className={"card rb-fold "+className}><button type="button" className="rb-fold-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><strong>{title}</strong><span className="ms-auto text-secondary">{summary}</span><i className={"bi bi-chevron-"+(open?"up":"down")}/></button><div hidden={!open}>{children}</div></section>;}

type Stats = { title: string; channel?: string; thumbnail?: string | null; tags?: string[]; subscribers?: number | null; views: number | null; likes: number | null; comments: number | null; checkedAt: string };
type Opportunity = { platform: string; audience: string; url: string };
type Discussion = { platform?: string; relevance?: number; id: string; title: string; url: string; points: number; comments: number; date: string };
type Workflow = { job_state?: string; job_error?: string; analysis_status?: string; discovered_opportunities?: unknown[]; promotion_states?: string[]; growth_state?: string; tracked_clicks?: number };
type ViewGrowth = {startedAt:string;baselineViews:number|null;history:{checkedAt:string;views:number}[]};
type Campaign = { viewGrowth?:ViewGrowth|null; workflow?: Workflow; id: string; platform: Platform; url: string; topic: string; audience: string; createdAt: string; baseline?: Stats; latest?: Stats; completed?: string[]; manual?: { reach: number; reactions: number; comments: number; checkedAt: string } };
const platforms: Platform[] = ["LinkedIn", "Facebook", "YouTube", "Website"];

function videoId(value: string) {
  const u = new URL(value);
  return u.hostname === "youtu.be" ? u.pathname.split("/")[1] : u.searchParams.get("v") || u.pathname.split("/")[2] || "";
}

function sameContent(a:string,b:string) {
  try {
    const x=new URL(a), y=new URL(b);
    if(detect(a)==="YouTube"&&detect(b)==="YouTube") return /^[A-Za-z0-9_-]{11}$/.test(videoId(a))&&videoId(a)===videoId(b);
    x.hash="";y.hash="";return x.href===y.href;
  } catch {return false;}
}

export default function Dashboard() {
  const [tab, setTab] = useState("Overview");
  const [distributionView, setDistributionView] = useState("Promotion");
  const [platform, setPlatform] = useState<Platform | "">("");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [audience, setAudience] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [ready, setReady] = useState(false);
  const duplicateCampaign = campaigns.find(c=>sameContent(c.url,url));
  const [results, setResults] = useState<Discussion[]>([]);
  const [, setOpportunities] = useState<Opportunity[]>([]);
  const [, setDiscoveryWarning] = useState("");
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [storageToken, setStorageToken] = useState(false);
  const [password,setPassword]=useState("");
  const [sessionState,setSessionState]=useState<"loading"|"ready"|"failed">("loading");
  const [campaignState,setCampaignState]=useState<"loading"|"ready"|"failed">("loading");
  const [localFailed,setLocalFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    async function checkSession(){
      try{
        const response=await fetch("/api/auth/workspace",{cache:"no-store",signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(typeof data?.authenticated!=="boolean")throw Error();
        if(live){
          setStorageToken(data.authenticated);
          setSessionState("ready");
        }
      }catch{if(live)setSessionState("failed");}
    }
    void checkSession();
    return()=>{live=false;};
  },[]);
  async function signIn(){setError("");try{const r=await fetch("/api/auth/workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})});const d=await r.json();if(!r.ok)throw Error(d.error);setPassword("");setStorageToken(true);}catch(e){setError(e instanceof Error?e.message:"Sign-in failed");}}
  async function signOut(){await fetch("/api/auth/workspace",{method:"DELETE"});setStorageToken(false);window.location.reload();}

  // Google returns here with the outcome of connecting a channel.
  useEffect(()=>{
    const status=new URLSearchParams(window.location.search).get("youtube");
    if(!status)return;
    const messages:Record<string,string>={connected:"YouTube connected. The first numbers arrive after the next worker run.",authorization_failed:"YouTube was not connected. Sign in to your workspace, then try again.",token_failed:"Google did not return lasting access. Check the client ID, secret and redirect address, then try again.",channel_failed:"Connected to Google, but YouTube refused access. Check that YouTube Data API v3 is enabled.",channel_selection_required:"No single YouTube channel was found on that Google account."};
    const timer=window.setTimeout(()=>{window.history.replaceState(null,"","/dashboard");setTab("Settings");if(status==="connected")setNotice(messages.connected);else setError(messages[status]||"YouTube could not be connected. Try again.");},0);
    return()=>window.clearTimeout(timer);
  },[]);
  const [analyticsSync,setAnalyticsSync]=useState("");
  useEffect(()=>{
    if(!storageToken||(!ready&&!localFailed))return;
    let stopped=false;let pending=false;
    async function poll(){
      if(pending)return;pending=true;
      try{
        const response=await fetch("/api/campaigns",{cache:"no-store",signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw Error("Measurement sync unavailable");
        const rows: (Workflow & {id:string;platform:Platform;post_url:string;topic:string;target_audience:string|null;created_at:string;view_growth?:ViewGrowth|null;baseline_reading?:Omit<Stats,"title">;latest_reading?:Omit<Stats,"title">})[]=await response.json();
        if(stopped)return;
        if(!Array.isArray(rows))throw Error("Invalid campaign response");
        setCampaigns(previous=>{
          const next=rows.map(row=>{
            const old=previous.find(c=>c.id===String(row.id)||sameContent(c.url,row.post_url));
            const reading=row.latest_reading;
            const latest=reading&&(!old?.latest||Date.parse(reading.checkedAt)>=Date.parse(old.latest.checkedAt))?{...old?.latest,...reading,title:old?.latest?.title||row.topic}:old?.latest;
            const baseline=old?.baseline??(row.baseline_reading?{...row.baseline_reading,title:row.topic}:undefined);
            return {...old,id:String(row.id),platform:row.platform,url:row.post_url,topic:row.topic,audience:row.target_audience||"",createdAt:row.created_at,latest,baseline,viewGrowth:row.view_growth,workflow:{job_state:row.job_state,job_error:row.job_error,analysis_status:row.analysis_status,discovered_opportunities:row.discovered_opportunities,promotion_states:row.promotion_states,growth_state:row.growth_state,tracked_clicks:row.tracked_clicks}};
          });
          return [...next,...previous.filter(c=>!next.some(n=>n.id===c.id||sameContent(n.url,c.url)))];
        });
        setCampaignState("ready");
        setAnalyticsSync("Database checked "+new Date().toLocaleTimeString());
      }catch{
        if(!stopped){
          setCampaignState(last=>last==="ready"?last:"failed");
          setAnalyticsSync("Sync unavailable · showing last readings");
        }
      }finally{pending=false;}
    }
    void poll();const timer=window.setInterval(()=>void poll(),60000);
    return ()=>{stopped=true;window.clearInterval(timer);};
  },[storageToken,ready,localFailed]);
  const [campaignFilter,setCampaignFilter] = useState("All");
  useEffect(()=>{if(!storageToken||!ready)return;const timer=window.setTimeout(()=>{void (async()=>{try{const saved=JSON.parse(localStorage.getItem("reachboost-campaigns-v1")||"[]") as Campaign[];for(const c of saved.filter(c=>!/^\d+$/.test(c.id))){await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({platform:c.platform,post_url:c.url,topic:c.topic,target_audience:c.audience})});}}catch{/* Existing browser campaigns remain available. */}})()},0);return()=>window.clearTimeout(timer)},[storageToken,ready]);
  const [objectives,setObjectives]=useState(["visibility","audience","engagement","followers"]);
  const [targets,setTargets]=useState<Record<string,string>>({clicks:"",views:"5",likes:"",comments:"",subscribers:""});
  const [durationDays,setDurationDays]=useState(30);
  const goals=Object.entries(targets).filter(([,v])=>v.trim()!=="").map(([metric,v])=>({metric,target:Number(v)}));
  const validGoals=goals.every(g=>Number.isSafeInteger(g.target)&&g.target>0&&g.target<=1000000000);
  /** Measures only. Posts go out through an approved plan. */
  async function publish(campaign: Campaign) {
    // Only link clicks can be measured outside YouTube.
    const usable=campaign.platform==="YouTube"?goals:goals.filter(g=>g.metric==="clicks");
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetch("/api/boost", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({platform:campaign.platform,url:campaign.url,topic:campaign.topic,audience:campaign.audience,objectives,consent:true,...(usable.length?{goals:usable,durationDays}:{})})});
      const data = await r.json(); if(!r.ok) throw Error(data.error || "Measuring could not start.");
      setNotice("Saved. Nothing was posted.");
    } catch(e) {setError(e instanceof Error ? e.message : "Measuring could not start.");} finally {setBusy(false);}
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
        setLocalFailed(true);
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

    setTab("Distribution");
    setDistributionView("Promotion");

    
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

  async function launch(channelLink?:string) {
    const input=channelLink || url;
    const existing=channelLink ? campaigns.find(c=>sameContent(c.url,input)) : duplicateCampaign;
    setError(""); setNotice(""); setResults([]); setOpportunities([]); setDiscoveryWarning("");
    const detected = detect(input);
    if (!detected || (!channelLink && platform && platform !== detected)) { setError("Enter a valid HTTPS URL matching your platform."); return; }
    if (detected !== "YouTube" && !content.trim()) { setError("Enter a content topic."); return; }
    if (detected === "YouTube" && !/^[A-Za-z0-9_-]{11}$/.test(videoId(input))) { setError("Enter a YouTube video URL."); return; }
    if (existing) { await boostCampaign(existing); return; }
    setBusy(true);
    try {
      let stats: Stats | undefined;
      if (detected === "YouTube") { try { stats = await fetchStats(input); } catch (e) { if (channelLink || !content.trim()) throw e; setError("Video statistics unavailable; continuing with promotion planning."); } }
      const topic = stats?.title?.slice(0, 200) || content.trim();
      const metadata = [stats?.title, ...(stats?.tags || [])].join(" ").toLowerCase();
      const suggestedAudience = /coding|programming|developer|javascript|software|web development/.test(metadata) ? "Software developers, web developers" + (/\bai\b|artificial intelligence/.test(metadata) ? ", AI enthusiasts" : "") : /\bai\b|artificial intelligence/.test(metadata) ? "AI enthusiasts" : /cooking|recipe|food/.test(metadata) ? "Home cooks and food enthusiasts" : /gaming|gameplay/.test(metadata) ? "Gaming enthusiasts" : "";
      const targetAudience = (!channelLink && audience.trim()) || suggestedAudience;
      const normalized = detected==="YouTube" ? "https://www.youtube.com/watch?v="+videoId(input) : input.trim();
      let saved = {id:crypto.randomUUID(),post_url:normalized,topic,target_audience:targetAudience,created_at:new Date().toISOString(),already_exists:false};
      if(storageToken){
        const response = await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({platform:detected,post_url:normalized,topic,target_audience:targetAudience})});
        saved = await response.json();
        if (!response.ok) throw Error((saved as {error?:string}).error || "Campaign storage failed");
      }
      const campaign: Campaign = { id: String(saved.id), platform: detected, url: saved.post_url, topic:saved.topic, audience:saved.target_audience||"", createdAt:saved.created_at, baseline: stats, latest: stats };
      setCampaigns(previous => [campaign, ...previous.filter(c=>c.id!==campaign.id && !sameContent(c.url,campaign.url))]);

      setSelected(campaign.id);

      setTab("Distribution");
      setDistributionView("Promotion");
      setContent(""); setAudience(""); setUrl(""); setPlatform("");
      await discover(topic);
      if(saved.already_exists)setNotice("This content is already added.");
      else if(!storageToken)setNotice("Campaign saved in this browser. Sign in once to sync and activate promotion.");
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

  const liveVideo = tab==="Overview" ? campaigns[0] : tab==="Distribution" ? campaigns.find(c=>c.id===selected) : undefined;
  const liveId=liveVideo?.platform==="YouTube"?liveVideo.id:"";
  const liveUrl=liveVideo?.platform==="YouTube"?liveVideo.url:"";
  const [liveStatus,setLiveStatus]=useState("");
  useEffect(()=>{
    if(!storageToken||!ready||!liveId||!liveUrl)return;
    let stopped=false,pending=false;
    async function pollVideo(){
      if(stopped||pending||document.visibilityState!=="visible")return;
      pending=true;
      try{
        const response=await fetch("/api/stats?id="+encodeURIComponent(videoId(liveUrl)),{cache:"no-store"});
        if(!response.ok)throw Error("Unavailable");
        const stats:Stats=await response.json();
        if(stopped)return;
        if(typeof stats.views!=="number"||!Number.isFinite(Date.parse(stats.checkedAt)))throw Error("Invalid reading");
        setCampaigns(previous=>previous.map(c=>c.id===liveId&&(!c.latest||Date.parse(stats.checkedAt)>=Date.parse(c.latest.checkedAt))?{...c,baseline:c.baseline??stats,latest:stats}:c));
        setLiveStatus("YouTube checked · refreshes every 60 seconds");
      }catch{if(!stopped)setLiveStatus("YouTube check unavailable · showing last reading");}
      finally{pending=false;}
    }
    void pollVideo();
    const timer=window.setInterval(()=>void pollVideo(),60000);
    document.addEventListener("visibilitychange",pollVideo);
    return()=>{stopped=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",pollVideo);};
  },[storageToken,ready,liveId,liveUrl]);

  const initialLoading=(!ready&&!localFailed)||sessionState==="loading"||
    (storageToken&&campaignState==="loading");
  const initialFailure=sessionState==="failed"||(storageToken?campaignState==="failed":localFailed);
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
          {[["Overview","grid"],/* ["Campaigns","megaphone"], */["Distribution","rocket-takeoff"],["Analytics","graph-up"],["Settings","gear"]].map(([name,icon])=><button key={name} type="button" aria-current={tab===name?"page":undefined} className="btn text-start" style={{background:tab===name?"#e8f1eb":"transparent"}} onClick={()=>{if(name==="Distribution"){setSelected("");setDistributionView("Promotion");}setTab(name);}}><i className={"bi bi-"+icon+" me-2"}/>{name==="Distribution"?"Smart Boost":name}</button>)}
          
        </nav>
      </aside>
      <div key={tab} className={"rb-main flex-grow-1 p-3 rb-"+tab.toLowerCase()} style={{minWidth:0}}>
      {initialLoading ? (
        <div className="d-flex flex-column align-items-center justify-content-center gap-3" style={{minHeight:"45vh"}} role="status">
          <span className="spinner-border" style={{color:"#176c56"}} aria-hidden="true" />
          <span className="text-secondary">Loading your dashboard…</span>
        </div>
      ) : initialFailure && !campaigns.length && tab!=="Settings" ? (
        <div className="card p-4 align-items-center gap-3" role="alert">
          <span>We couldn’t load your dashboard.</span>
          <button type="button" className="btn btn-primary" onClick={()=>window.location.reload()}>Try again</button>
        </div>
      ) : <>
      {initialFailure && <div className="alert alert-warning" role="alert">Dashboard sync unavailable. Saved data may be out of date. <button type="button" className="btn btn-link" onClick={()=>window.location.reload()}>Try again</button></div>}
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-3">
        <div><div className="small text-secondary">WORKSPACE / {tab==="Distribution"?"SMART BOOST":tab.toUpperCase()}</div><h1 className="fw-bold mt-1 mb-1">{tab==="Overview"?"Overview":tab==="Distribution"?"Smart Boost":tab}</h1><p className="text-secondary mb-0">{tab==="Analytics"?"Compare measured campaign performance.":tab==="Distribution"?"Reach the right audience, not just bigger numbers.":tab==="Settings"?"Manage platform connections.":tab==="Campaigns"?"Manage and promote existing posts.":"Track, distribute and grow your content."}</p></div>
        {tab==="Overview"&&<button className="btn btn-primary" onClick={()=>{setSelected("");setTab("Distribution");}}><i className="bi bi-plus-lg me-2"/>New boost</button>}
      </div>
      {error && <div role="alert" className="alert alert-warning">{error}</div>}
      {notice && <div role="status" className="alert alert-info">{notice}</div>}
      {tab==="Analytics" && <>
      <div className="row g-3 mb-3">
        {[["Total campaigns",campaigns.length,"megaphone"],["Tracked YouTube video views",tracked.length?views:"—","eye"],["Tracked content engagements",tracked.length||campaigns.some(c=>c.manual)?engagements+manualEngagements:"—","heart"],["Clicks on tracked links",storageToken?campaigns.reduce((n,c)=>n+(c.workflow?.tracked_clicks??0),0):"—","cursor"]].map(([label,value,icon])=><div className="col-6 col-xl-3" key={label}><div className="card border-0 shadow-sm h-100"><div className="card-body"><div className="d-flex justify-content-between text-secondary small">{label}<i className={"bi bi-"+icon} style={{color:"#176b54"}}/></div><h2 className="fw-bold mt-2 mb-0">{value}</h2></div></div></div>)}
      </div>
      {tab==="Analytics" && <div className="row g-3 mb-3">
        <div className="col-xl-8"><div className="card border-0 shadow-sm h-100"><div className="card-body p-3">
        <div className="d-flex justify-content-between align-items-start"><div><h5 className="fw-bold mb-1">Tracked video performance</h5><p className="small text-secondary mb-2">Tracked YouTube video views · first vs latest measurement</p></div><span className="small text-secondary"><i className="bi bi-circle-fill me-1" style={{color:"#176b54",fontSize:8}}/>Tracked views</span></div>
        {(()=>{const measured=tracked.filter(c=>c.baseline?.views!=null&&c.latest?.views!=null&&c.baseline.checkedAt!==c.latest.checkedAt);const first=measured.reduce((n,c)=>n+(c.baseline?.views??0),0);const last=measured.reduce((n,c)=>n+(c.latest?.views??0),0);const delta=last-first;const max=Math.max(1,first,last)*1.2;const y=(v:number)=>105-85*v/max;return <><div className="d-flex align-items-center gap-3"><span className="fs-3 fw-bold">{views.toLocaleString()}</span>{measured.length>0&&<span className={"small fw-semibold "+(delta>0?"text-success":delta<0?"text-danger":"text-secondary")}>{delta>0?"+":""}{delta} views</span>}</div>{measured.length?<svg viewBox="0 0 600 125" role="img" aria-label={"First measurement "+first+" views, latest "+last+" views"} style={{width:"100%",height:70}} preserveAspectRatio="none"><defs><linearGradient id="rb-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#176b54" stopOpacity=".20"/><stop offset="100%" stopColor="#176b54" stopOpacity="0"/></linearGradient></defs>{[20,48,76,105].map(v=><line key={v} x1="28" x2="575" y1={v} y2={v} stroke="#e5e7eb" strokeDasharray="4 4"/>)}<path d={`M28 105 L28 ${y(first)} L575 ${y(last)} L575 105 Z`} fill="url(#rb-area)"/><path d={`M28 ${y(first)} L575 ${y(last)}`} fill="none" stroke="#176b54" strokeWidth="3" vectorEffect="non-scaling-stroke"/><circle cx="28" cy={y(first)} r="4" fill="#176b54"/><circle cx="575" cy={y(last)} r="4" fill="#176b54"/></svg>:<div className="rounded text-center py-3 my-2" style={{background:"#eef4ee"}}><i className="bi bi-graph-up fs-4" style={{color:"#176b54"}}/><div className="small text-secondary">Collect another measurement to see growth.</div></div>}{measured.length>0&&<div className="d-flex justify-content-between small text-secondary"><span>First · {first}</span><span>Latest · {last}</span></div>}<div className="d-flex justify-content-between align-items-center mt-1"><small className="text-secondary">{measured.length?"Two-point comparison, not daily history":"Historical data not available yet"}</small><button className="btn btn-sm btn-outline-primary" disabled={busy||!tracked.length} onClick={()=>{if(tracked[0])void refresh(tracked[0]);}}><i className="bi bi-arrow-clockwise me-1"/>Refresh latest campaign</button></div></>})()}
        </div></div></div>
        <div className="col-xl-4"><div className="card border-0 shadow-sm h-100"><div className="card-body p-3"><h5 className="fw-bold mb-2">Platform performance</h5>{platforms.map(p=><div className="d-flex align-items-center gap-2 border-bottom py-2" key={p}><i className={"bi bi-"+p.toLowerCase()+" fs-4"} style={{color:p==="YouTube"?"#dc2626":"#0866ff"}}/><span>{p}</span><span className="ms-auto small text-secondary">{p==="YouTube"?(tracked.length?views+" views":"No data"):"Manual tracking"}</span></div>)}</div></div></div>
      </div>}</>}
      {tab==="Settings" && <><Fold title="Workspace sign-in" summary={storageToken?"Signed in":"Sign-in required"} className="mb-2"><div className="card-body">{storageToken?<><p>Signed in securely. Campaign measurements update automatically.</p><button className="btn btn-outline-secondary" onClick={()=>void signOut()}>Sign out</button></>:<><input type="password" autoComplete="current-password" aria-label="Workspace password" className="form-control mb-2" value={password} onChange={e=>setPassword(e.target.value)}/><button className="btn btn-primary" disabled={!password} onClick={()=>void signIn()}>Sign in</button></>}</div></Fold>{storageToken&&<Fold title="Setup checklist" className="mb-2"><SetupChecklist/></Fold>}<Fold title="Bluesky, Mastodon and YouTube" initial={false} className="mb-2">{storageToken?<ChannelConnections/>:<p className="card-body mb-0">Sign in to your workspace first.</p>}</Fold><Fold title="LinkedIn integration" initial={false}><LinkedInConnection/></Fold><Fold title="Platform connections" initial={false}><div className="card-body"><div className="row g-3">{platforms.filter(p=>p!=="Website").map(p=><div className="col-md-4" key={p}><div className="card h-100"><div className="card-body"><i className={"bi bi-"+p.toLowerCase()+" rb-platform-icon"} style={{color:p==="YouTube"?"#dc2626":"#0866ff"}}/><h5 className="mt-3">{p}</h5><span className="rb-status">{p==="YouTube"?"Server API configuration":"Authorization pending"}</span><p className="small text-secondary mt-3 mb-0">{p==="YouTube"?"Refresh a campaign to verify API access.":"Manual tracking is available until analytics integration is approved."}</p></div></div></div>)}</div></div></Fold><Fold title="Security" initial={false} className="mt-2"><div className="card-body"><p className="text-secondary small mb-0">Manage credentials privately in server environment variables. Never share API keys or tokens.</p></div></Fold></>}

      {/* Existing content selector retained for future use. */}
      {/* {tab==="Distribution" && <div className="card rb-smart-toolbar"><div className="card-body rb-smart-toolbar-inner"> */}
      {/* {tab==="Distribution" && <section className="rb-smart-selector" aria-label="Choose campaign"><div className="d-flex align-items-center gap-3"><label htmlFor="rb-campaign-select" className="fw-semibold mb-0">Existing content</label><select id="rb-campaign-select" className="form-select flex-grow-1" value={current?.id||""} disabled={busy||!campaigns.length} onChange={e=>{const campaign=campaigns.find(c=>c.id===e.target.value);if(campaign)void boostCampaign(campaign);}}><option value="" disabled>{campaigns.length?"Select content":"No content yet"}</option>{campaigns.map(c=><option key={c.id} value={c.id}>{c.topic} · {c.platform}</option>)}</select></div></section>} */}
      {/*  */}
      {/* </div></div>} */}

      {/* Campaign creation is retained and reused directly in Smart Boost. */}
      {tab==="Distribution" && !current && <ContentList onPrepare={link=>void launch(link)} campaigns={campaigns} signedIn={storageToken} busy={busy} onOpen={c=>void boostCampaign(c)}/>}
      {tab==="Distribution" && !current && <div className="rb-create card"><div className="card-body">
        <form onSubmit={e=>{e.preventDefault();void launch();}}>
          <div className="rb-quick-form">
            <div><label htmlFor="post-url" className="form-label fw-semibold">Content link</label><div className="input-group"><span className="input-group-text bg-white"><i className={platform?"bi bi-"+platform.toLowerCase():"bi bi-link-45deg"}/></span><input id="post-url" type="url" required className="form-control" placeholder="https://..." value={url} onChange={e=>{setUrl(e.target.value);setPlatform(detect(e.target.value)||"");setContent("");setAudience("");}}/></div></div>
            {platform&&platform!=="YouTube"&&<div><label htmlFor="topic" className="form-label fw-semibold">Topic</label><input id="topic" required maxLength={200} className="form-control" placeholder="Content topic" value={content} onChange={e=>setContent(e.target.value)}/></div>}
            {platform&&platform!=="YouTube"&&<div><label htmlFor="audience" className="form-label fw-semibold">Audience <span className="fw-normal text-secondary">(optional)</span></label><input id="audience" className="form-control" placeholder="e.g. Software developers" value={audience} onChange={e=>setAudience(e.target.value)}/></div>}
            {duplicateCampaign?<button type="button" disabled={busy||!objectives.length} className="btn btn-primary rb-create-submit" onClick={()=>void boostCampaign(duplicateCampaign)}>Continue Smart Boost</button>:<button disabled={busy||!ready||!platform||!objectives.length} className="btn btn-primary rb-create-submit">{busy?"Analyzing…":"Smart Boost"}</button>}
          </div><div className="d-flex justify-content-between flex-wrap gap-2 mt-2 small text-secondary"><span role="status">{duplicateCampaign?"Existing content detected.":platform?platform+" link detected.":"Supports YouTube, LinkedIn, Facebook, and any website or blog."}</span><span>Organic growth · 0 NOK advertising budget · Approval required before publication.</span></div>
        <div className="mt-3 pt-3 border-top"><strong>What would you like to achieve?</strong><div className="row g-2 mt-1">{[["visibility","Increase visibility"],["audience","Reach relevant audiences"],["engagement","Improve genuine engagement"],["followers","Grow subscribers / followers"]].map(([id,label])=><div className="col-12 col-md-6 col-xl-3" key={id}><label className="form-check"><input type="checkbox" className="form-check-input" checked={objectives.includes(id)} onChange={e=>{setObjectives(old=>e.target.checked?[...old,id]:old.filter(x=>x!==id));}}/><span className="form-check-label">{label}</span></label></div>)}</div><small className="text-secondary">These are growth preferences, not guaranteed outcomes.</small></div></form></div></div>}

      {tab==="Distribution" && current && <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2"><div><h2 className="h5 mb-0 text-break">{current.topic}</h2><small className="text-secondary">{[current.platform,current.latest?.views!=null&&current.latest.views.toLocaleString("en-GB")+" views",current.latest?.views!=null&&current.baseline?.views!=null&&current.latest.views>current.baseline.views&&"+"+(current.latest.views-current.baseline.views).toLocaleString("en-GB")+" since added"].filter(Boolean).join(" · ")}</small></div><button className="btn btn-outline-primary" disabled={busy} onClick={()=>{setSelected("");setUrl("");setPlatform("");}}>All content</button></div>}
      {tab==="Distribution" && current && !storageToken && <div className="card mb-2"><div className="card-body"><p>Sign in to share this and count the results.</p><button className="btn btn-primary" onClick={()=>setTab("Settings")}>Sign in to workspace</button></div></div>}
      {tab==="Distribution" && current?.platform==="YouTube" && storageToken && /^\d+$/.test(current.id) && <YouTubeUpdate key={"up"+current.id} campaignId={current.id}/>}
      {tab==="Distribution" && current && storageToken && /^\d+$/.test(current.id) && <AcquisitionPanel key={current.id} campaignId={current.id} title={current.topic} onSettings={()=>setTab("Settings")}>
        {current.platform==="YouTube" && <YouTubeOptimizer key={"yt"+current.id} campaignId={current.id} onSettings={()=>setTab("Settings")}/>}
        {distributionView==="Promotion" && <Fold title="Measurement targets" initial={false} className="mb-2"><div className="card-body"><div className="row g-2">{[["clicks","Link clicks"],["views","Views"],["likes","Likes"],["comments","Comments"],["subscribers","Channel subscribers"]].filter(([metric])=>current.platform==="YouTube"||metric==="clicks").map(([metric,label])=><div className="col-6 col-lg" key={metric}><label className="form-label d-block">{label}<input type="number" min="1" max="1000000000" step="1" className="form-control" value={targets[metric]} placeholder="Skip" onChange={e=>{setTargets(t=>({...t,[metric]:e.target.value}));}}/></label></div>)}<div className="col-6 col-lg"><label className="form-label d-block">Duration<select className="form-select" value={durationDays} onChange={e=>{setDurationDays(Number(e.target.value));}}>{[7,30,90,0].map(d=><option key={d} value={d}>{d?d+" days":"Until targets met"}</option>)}</select></label></div></div><small className="text-secondary">Optional measurement milestones, not purchased engagement or delivery commitments. Duration applies only when a target is entered. {current.platform==="YouTube"&&"Subscriber counts are channel-wide and may be rounded."}</small><div><button className="btn btn-outline-primary mt-2" disabled={busy||!validGoals} onClick={()=>void publish(current)}>{current.workflow?.job_state?"Save targets":"Start measuring"}</button></div></div></Fold>}
        {!!current.workflow?.job_state&&(()=>{const campaign=current||campaigns[0];const w=storageToken?campaign?.workflow:undefined;const promotions=w?.promotion_states||[];const published=promotions.includes("published");const problem=promotions.some(p=>p==="failed"||p==="uncertain");const finished=w?.growth_state==="goal_achieved"||w?.growth_state==="completed";const paused=w?.growth_state==="paused"||w?.job_state==="paused";const stages=[{label:"Analyze",status:!w?"Not verified":w.analysis_status==="completed"||w.analysis_status==="ready"?"Analyzed":"Pending"},{label:"Discover",status:w?.discovered_opportunities?.length?"Audiences found":current?.id===campaign?.id&&results.length>0?"Research found":"Pending"},{label:"Distribute",status:published?"Published":problem?"Review required":promotions.includes("processing")?"Running":promotions.includes("approved")?"Queued":w?"Approval required":"Pending"},{label:"Monitor",status:finished?"Finished":paused?"Paused":w?.job_error?"Review required":w?.job_state==="monitoring"?"Monitoring":w?.job_state==="queued"?"Queued":"Not started"},{label:"Optimize",status:published?"Comparing places":"Waiting for results"},{label:"Complete",status:finished?(w?.growth_state==="goal_achieved"?"Goal achieved":"Ended"):"Not reached"}];const activity=!storageToken?"Sign in in Settings to retrieve actual execution status.":!w?"Waiting for verified campaign status.":finished?"Campaign monitoring has finished.":paused?"Campaign monitoring is paused.":problem?"Publication needs verification before retrying.":w.job_error|| (published?"Authorized publication confirmed.":promotions.includes("processing")?"Executing authorized promotion.":promotions.includes("approved")?"Promotion queued for execution.":w.job_state==="monitoring"?"Collecting platform measurements.":"Waiting for campaign activation or authorization.");return <Fold title="Smart Boost Engine" initial={false} className="rb-workflow mb-2" summary={!storageToken?"Sign-in required":!w?"Status not verified":finished?stages[5].status:paused?"Paused":stages.find(s=>["Review required","Running","Monitoring","Queued"].includes(s.status))?.status||"Pending"}><div className="card-body"><div className="rb-engine-track" aria-label="Campaign execution status">{stages.map((stage,i)=>{const done=["Analyzed","Audiences found","Published","Finished","Goal achieved"].includes(stage.status);const active=["Running","Monitoring","Queued"].includes(stage.status);const destination=["Distribution","Distribution","Distribution","Analytics","Distribution","Analytics"][i];const selectedPage=tab===destination&&(destination!=="Distribution"||(i===2&&distributionView==="Promotion"));return <button key={stage.label} type="button" aria-label={stage.label+": "+stage.status+". Open "+(destination==="Distribution"?"Smart Boost":destination)} aria-current={selectedPage?"location":undefined} disabled={i===4} onClick={()=>{setTab(destination);if(destination==="Distribution"){if(campaign)setSelected(campaign.id);setDistributionView("Promotion");}}} className={"rb-engine-stage "+(selectedPage?"page-active ":"")+(done?"done":active?"running":["Review required","Approval required","Ended"].includes(stage.status)?"attention":"")}><span className="rb-engine-node">{done?<i className="bi bi-check-lg"/>:i===5?<i className="bi bi-flag"/>:i+1}</span><strong>{stage.label}</strong><small>{stage.status}</small></button>})}</div><div className="rb-engine-activity"><i className="bi bi-activity me-2"/><strong>Current activity: </strong>{activity}</div></div></Fold>})()}
      </AcquisitionPanel>}
      {tab==="Distribution" && current && distributionView==="Video stats" && !current.latest && <Fold title="Growth measurements" className=""><div className="card-body">{current.platform==="YouTube"?<button className="btn btn-primary" disabled={busy} onClick={()=>void refresh(current)}>Fetch video statistics</button>:<form key={current.id} onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);const manual={reach:Number(data.get("reach")),reactions:Number(data.get("reactions")),comments:Number(data.get("comments")),checkedAt:new Date().toISOString()};setCampaigns(previous=>previous.map(c=>c.id===current.id?{...c,manual}:c));}}><p className="small text-secondary">Manual platform readings; API measurement not connected.</p><div className="row g-2">{[["reach","Reach"],["reactions","Reactions"],["comments","Comments"]].map(([name,label])=><div className="col-md-4" key={name}><label className="form-label">{label}<input name={name} type="number" min="0" step="1" required className="form-control" defaultValue={current.manual?.[name as "reach"|"reactions"|"comments"]}/></label></div>)}</div><button className="btn btn-primary mt-2">Save measurement</button></form>}</div></Fold>}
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
      {tab==="Overview" && <div className="rb-dynamic-overview">
        {campaigns[0]?(()=>{const c=campaigns[0],id=c.platform==="YouTube"&&/^[\w-]{11}$/.test(videoId(c.url))?videoId(c.url):"",clicks=c.workflow?.tracked_clicks??0;
          const image=c.latest?.thumbnail||(id?"https://i.ytimg.com/vi/"+id+"/mqdefault.jpg":"");
          const figures:[string,number|null|undefined,number|null|undefined][]=c.platform==="YouTube"?[["Views",c.latest?.views,c.baseline?.views],["Likes",c.latest?.likes,c.baseline?.likes],["Comments",c.latest?.comments,c.baseline?.comments]]:[["Reach",c.manual?.reach,null],["Reactions",c.manual?.reactions,null],["Comments",c.manual?.comments,null]];
          return <><section className="card" aria-label="Newest content"><div className="card-body d-flex flex-wrap align-items-center gap-3"><div className="rb-content-thumb rb-overview-thumb" style={image?{backgroundImage:"url("+JSON.stringify(image)+")"}:undefined}>{!image&&<i className={"bi bi-"+c.platform.toLowerCase()}/>}</div><div className="me-auto" style={{minWidth:0}}><strong className="text-break">{c.topic}</strong><div className="small text-secondary">{c.platform}{c.latest?.checkedAt&&" · Checked "+new Date(c.latest.checkedAt).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</div></div>{c.platform==="YouTube"&&<button className="btn btn-outline-primary" disabled={busy} onClick={()=>void refresh(c)}>Check now</button>}<button className="btn btn-primary" disabled={busy} onClick={()=>void boostCampaign(c)}>Open Smart Boost <i className="bi bi-arrow-right"/></button></div></section>
          {c.platform==="YouTube"&&storageToken&&<div className="small text-secondary" role="status">{liveStatus||"Automatic YouTube refresh every 60 seconds"} · YouTube counts may be delayed</div>}{c.platform==="YouTube"&&c.viewGrowth&&(()=>{const g=c.viewGrowth!,v=c.latest?.views,base=g.baselineViews,delta=v!=null&&base!=null?v-base:null,target=base==null?null:base+5,progress=delta==null?0:Math.min(5,Math.max(0,delta));return <section className="card"><div className="card-body"><strong>YouTube view growth</strong><div className="fs-3 fw-bold">{v?.toLocaleString()??"—"} views</div><div className="small text-secondary">{delta==null?"Waiting for a baseline":(delta>0?"+":"")+delta+" views since pre-promotion reading"} · {base==null?"Baseline unavailable":"Baseline "+base+" views"} · Started {new Date(g.startedAt).toLocaleString("en-GB")}</div><div className="progress my-2" role="progressbar" aria-label="Progress toward five additional views" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={5}><div className="progress-bar bg-success" style={{width:(progress/5*100)+"%"}}/></div><small>{delta==null?"Waiting for baseline and measurement":progress+" / 5 additional views · "+(5-progress)+" remaining · Total target "+target} · Five-view proof of concept</small><div className="small text-secondary mt-2">Total video growth, not views attributed to ReachBoost.</div><details className="mt-2"><summary>Saved view history ({g.history.length} readings)</summary>{g.history.length?<table className="table table-sm mb-0"><thead><tr><th>Checked</th><th>Views</th></tr></thead><tbody>{g.history.map((h,i)=><tr key={i}><td>{new Date(h.checkedAt).toLocaleString("en-GB")}</td><td>{h.views}</td></tr>)}</tbody></table>:<p className="small text-secondary">Waiting for the background worker to save a reading.</p>}</details></div></section>})()}<div className="rb-kpis">{figures.map(([label,value,first])=><section className="card" key={label}><div className="card-body"><small className="text-secondary">{label}</small><div className="rb-result-number">{value==null?"—":value.toLocaleString("en-GB")}</div><small className="text-secondary d-block mt-1">{value==null?"Not measured yet":first==null?"First reading":value===first?"No change since added":(value>first?"+":"")+(value-first).toLocaleString("en-GB")+" since added"}</small></div></section>)}<section className="card"><div className="card-body"><small className="text-secondary">Clicks from ReachBoost</small><div className="rb-result-number">{storageToken?clicks.toLocaleString("en-GB"):"—"}</div><small className="text-secondary d-block mt-1">On links ReachBoost shared</small></div></section></div></>;})():<section className="card"><div className="card-body">No content yet. Click New boost to add your first link.</div></section>}
        {campaigns.length>1&&<Fold title={"All "+campaigns.length+" items together"} initial={false} className=""><div className="card-body"><small className="text-secondary d-block mb-2">Everything ReachBoost measures, added up. Not channel totals.</small><small className="text-secondary">{storageToken?analyticsSync||"Connecting to measurements…":"Sign in in Settings for automatic database updates."}</small>{platforms.filter(p=>campaigns.some(c=>c.platform===p)).map(p=>{const list=campaigns.filter(c=>c.platform===p);const readings=list.map(c=>c.latest?.views??c.manual?.reach).filter((v):v is number=>v!=null);const comparable=list.filter(c=>c.latest?.views!=null&&c.baseline?.views!=null);const change=comparable.reduce((n,c)=>n+(c.latest?.views??0)-(c.baseline?.views??0),0);return <div className="rb-result-row" key={p}><span><i className={"bi bi-"+p.toLowerCase()+" me-2"}/>{p}<small className="d-block">{p==="YouTube"?"Tracked videos · API readings":"Tracked posts · manual readings"}</small></span><div className="text-end"><strong>{readings.length?readings.reduce((n,v)=>n+v,0).toLocaleString():"—"} {p==="YouTube"?"video views":"post reach"}</strong><small className="d-block text-secondary">{comparable.length?(change>0?"+":"")+change+" views since baseline":"Growth unavailable"}</small></div></div>})}{tracked.length>0&&<div className="rb-result-row"><span>Likes, reactions and comments</span><strong>{(engagements+manualEngagements).toLocaleString("en-GB")}</strong></div>}</div></Fold>}
      </div>}

      {tab==="Campaigns" && <div className="rb-campaign-list"><div className="rb-list-toolbar"><h5 className="mb-0">Your campaigns <span className="text-secondary fw-normal">{campaigns.length}</span></h5><div className="d-flex gap-1 flex-wrap">{["All",...platforms].map(p=><button key={p} aria-pressed={campaignFilter===p} className={"btn btn-sm "+(campaignFilter===p?"rb-filter-active":"btn-light")} onClick={()=>setCampaignFilter(p)}>{p}</button>)}</div></div>
        {campaigns.filter(c=>campaignFilter==="All"||c.platform===campaignFilter).map(c=><article key={c.id} className="rb-campaign-tile"><div className={"rb-content-thumb rb-thumb-"+c.platform.toLowerCase()} style={c.latest?.thumbnail?{backgroundImage:"url("+JSON.stringify(c.latest.thumbnail)+")"}:undefined}>{!c.latest?.thumbnail&&<i className={"bi bi-"+c.platform.toLowerCase()}/>}</div><div className="rb-campaign-info"><div className="fw-semibold text-break">{c.topic}</div><small className="text-secondary">{c.platform}{c.audience?" · For "+c.audience:""} · Added {new Date(c.createdAt).toLocaleDateString("en-GB")}</small></div><div className="rb-metrics-wrap"><div className="rb-tile-metrics">{[[c.platform==="YouTube"?"Views":"Reach",c.latest?.views??c.manual?.reach,c.baseline?.views],[c.platform==="YouTube"?"Likes":"Reactions",c.latest?.likes??c.manual?.reactions,c.baseline?.likes],["Comments",c.latest?.comments??c.manual?.comments,c.baseline?.comments]].map(([label,value,baseline])=><div key={String(label)}><small>{label}</small><strong>{typeof value==="number"?value.toLocaleString():"—"} {typeof value==="number"&&typeof baseline==="number"&&value!==baseline&&<span className="rb-delta">{value>baseline?"+":""}{value-baseline}</span>}</strong></div>)}</div><small className="text-secondary">{c.latest?.checkedAt||c.manual?.checkedAt?"Checked "+new Date(c.latest?.checkedAt||c.manual?.checkedAt||"").toLocaleDateString("en-GB"):"No measurements yet"}</small></div><div className="rb-tile-actions"><button className="btn btn-primary" disabled={busy} onClick={()=>void boostCampaign(c)}><i className="bi bi-rocket-takeoff me-2"/>Smart Boost</button>{c.platform==="YouTube"&&<button className="btn btn-outline-secondary" disabled={busy} onClick={()=>void refresh(c)} aria-label="Refresh statistics"><i className="bi bi-arrow-clockwise"/></button>}</div></article>)}
        {!campaigns.filter(c=>campaignFilter==="All"||c.platform===campaignFilter).length&&<p className="text-secondary py-3">No campaigns in this view.</p>}</div>}
      {tab==="Analytics" && <div className="rb-recent card border-0 shadow-sm"><div className="card-body p-3">
        <div className="d-flex align-items-center justify-content-between mb-2"><h5 className="fw-bold mb-0">Campaigns</h5></div>
        {!campaigns.length ? <p className="text-muted text-center py-3 mb-0">No campaigns yet.</p> : <div className="table-responsive rb-table"><table className="table table-sm align-middle mb-0"><thead className="table-light"><tr className="small text-secondary"><th scope="col">Campaign</th><th scope="col">Views / reach</th><th scope="col">Engagements</th><th scope="col">Growth</th><th scope="col" className="text-end">Actions</th></tr></thead><tbody>
        {campaigns.map(c=>{const reach=c.latest?.views??c.manual?.reach;const engagement=c.latest?.likes!=null&&c.latest?.comments!=null?c.latest.likes+c.latest.comments:c.manual?c.manual.reactions+c.manual.comments:null;const growth=c.latest?.views!=null&&c.baseline?.views!=null?c.latest.views-c.baseline.views:null;return <tr key={c.id}><td style={{maxWidth:320}}><div className="d-flex align-items-center gap-2"><span className="rounded d-inline-flex align-items-center justify-content-center flex-shrink-0" style={{width:34,height:34,background:c.platform==="YouTube"?"#fef2f2":"#eff6ff",color:c.platform==="YouTube"?"#dc2626":"#0866ff"}}><i className={"bi bi-"+c.platform.toLowerCase()}/></span><div style={{minWidth:0}}><div className="fw-semibold small text-break" title={c.topic}>{c.topic}</div><small className="text-secondary">{c.platform}</small></div></div></td><td className="small">{reach?.toLocaleString()??"—"}</td><td className="small">{engagement?.toLocaleString()??"—"}</td><td className={"small "+(growth!=null&&growth>0?"text-success":growth!=null&&growth<0?"text-danger":"text-secondary")}>{growth==null?"—":(growth>0?"+":"")+growth.toLocaleString()}</td><td className="text-end text-nowrap"><a className="btn btn-sm btn-outline-secondary me-1" href={c.url} target="_blank" rel="noreferrer" title="Open original post" aria-label={"Open original post: "+c.topic}><i className="bi bi-box-arrow-up-right"/></a>{c.platform==="YouTube"&&<button disabled={busy} className="btn btn-sm btn-outline-secondary me-1" title="Refresh statistics" aria-label={"Refresh statistics: "+c.topic} onClick={()=>void refresh(c)}><i className="bi bi-arrow-clockwise"/></button>}<button disabled={busy} className="btn btn-sm btn-outline-primary" onClick={()=>void boostCampaign(c)}><i className="bi bi-rocket-takeoff me-1"/>Boost</button></td></tr>})}
        </tbody></table></div>}
      </div></div>}
      </>}
      </div>
      <style jsx global>{`
        .rb-fold-toggle{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;background:transparent;border:0;text-align:left;color:inherit;font-size:15px}.rb-fold-toggle:hover{background:#edf2ed}.rb-fold-toggle:focus-visible{outline:2px solid #17654f;outline-offset:-3px}.rb-fold>[hidden]{display:none!important}.rb-fold>.card-body,.rb-fold>div>.card-body{padding-top:4px}.rb-fold{min-width:0;align-self:start;width:100%}.rb-workspace {background:#f6f5f1!important;color:#252c28;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}
        .rb-workspace>aside {background:#ffffff!important;min-width:200px;border-right:1px solid #e4e5de;}
        .rb-sidebar-label {display:flex;align-items:center;gap:10px;margin:4px 0 24px;font-size:13px;}
        .rb-sidebar-label small {display:block;color:#737c74;font-size:11px;}
        .rb-brand-icon {background:#176b54;color:white;border-radius:10px;padding:9px;font-size:18px;}
        .rb-workspace nav .btn {border:0;border-radius:9px;padding:10px 12px;font-size:14px;}
        .rb-workspace nav .btn:hover {background:#edf2ed!important;}
        .rb-workspace nav .btn[aria-current=page] {background:#e8f1eb!important;color:#14543f!important;font-weight:650;}
        .rb-distribution {min-width:0;max-width:100%;overflow-x:hidden!important;gap:8px;} .rb-distribution .rb-quick-form {display:flex;flex-wrap:wrap;align-items:end;gap:10px;} .rb-distribution .rb-quick-form>div {flex:1 1 240px;min-width:0;} .rb-distribution .rb-smart-grid>* {min-width:0;} .rb-main h1 {font-size:1.85rem;letter-spacing:-.045em;}
        .rb-main h5 {font-size:1.125rem;font-weight:650;letter-spacing:-.015em;}
        .rb-main .btn {border-radius:8px;font-size:.9rem;}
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
        .rb-smart-toolbar {margin-bottom:12px;}
        .rb-smart-toolbar-inner {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;align-items:end;}
        .rb-smart-selector .form-label {font-size:.78rem;margin-bottom:4px;}
        .rb-smart-nav {min-width:0;}
        .rb-channel-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
        .rb-channel-grid .rb-channel {border:1px solid #e4e5de;border-radius:8px;padding:8px;gap:6px;min-width:0;}
        .rb-channel-grid .rb-channel>span {min-width:0;}
        .rb-distribution .rb-audience-grid {grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);}
        .rb-distribution .rb-live .rb-result {padding:6px 0;}
        @media(max-width:991px){.rb-smart-toolbar-inner {grid-template-columns:1fr;}}
        @media(max-width:600px){.rb-channel-grid {grid-template-columns:1fr;}}
        .rb-smart-tabs {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}
        .rb-smart-step {display:flex;align-items:center;gap:10px;text-align:left;border:0;background:transparent;border-radius:9px;padding:10px;color:#34433c;}
        .rb-smart-step.active {background:#e0eee5;color:#17634d;}
        .rb-smart-step small {display:block;font-size:.72rem;}
        .rb-step-number {border:1px solid currentColor;border-radius:50%;width:26px;height:26px;display:grid;place-items:center;flex-shrink:0;}
        .rb-smart-grid {display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:12px;align-items:start;}
        .rb-distribution .rb-audience-grid {grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);overflow:visible;flex:0 0 auto;}
        @media(max-width:767px){.rb-smart-grid,.rb-smart-tabs,.rb-distribution .rb-audience-grid {grid-template-columns:1fr;}}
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
        .rb-campaign-list {min-width:0;overflow:auto;align-self:stretch;flex:0 1 auto;min-height:0;}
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
        .rb-dynamic-overview {display:flex;flex-direction:column;gap:12px;}
        .rb-kpis {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;}
        .rb-flow {display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;text-align:center;padding:8px 0;}
        .rb-flow-step {border:0;background:transparent;color:inherit;border-radius:8px;padding:5px;position:relative;min-width:0;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:.8rem;}
        .rb-workflow .card-body {padding:10px 14px;}

        .rb-workflow .rb-fold-toggle{padding:8px 12px;}
        .rb-main .rb-workflow .card-body{padding:4px 12px 8px!important;}
        .rb-engine-track{padding:2px 0 5px!important;gap:4px;}
        .rb-engine-stage{padding:0!important;gap:2px!important;}
        .rb-engine-stage.page-active,.rb-engine-stage:not(:disabled):hover{background:transparent!important;}
        .rb-engine-stage.page-active strong{color:#17634d;}
        .rb-engine-stage.page-active .rb-engine-node{outline:2px solid #17634d;outline-offset:2px;}
        .rb-engine-node{width:26px!important;height:26px!important;font-size:.8rem;}
        .rb-engine-stage:not(:last-child)::after{top:13px!important;}
        .rb-engine-activity{padding-top:4px!important;}
        .rb-campaign-options{display:flex;gap:8px;overflow-x:auto;padding:2px;}
        .rb-campaign-option{display:flex;align-items:center;gap:10px;text-align:left;border:1px solid #dce3df;background:white;border-radius:8px;padding:8px 12px;flex:0 0 auto;max-width:100%;color:inherit;}
        .rb-campaign-option span{display:flex;flex-direction:column;min-width:0;}
        .rb-campaign-option small{color:#65756c;}
        .rb-campaign-option.selected{border-color:#17634d;background:#edf5f0;color:#17634d;}
        .rb-campaign-option:focus-visible{outline:2px solid #17634d;}
         .rb-engine-track{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;padding:5px 0 8px;}
         .rb-engine-stage{border:0;background:transparent;color:inherit;border-radius:8px;padding:4px 0;position:relative;display:flex;align-items:center;flex-direction:column;gap:3px;text-align:center;font-size:.95rem;}
         .rb-engine-stage:not(:last-child)::after{content:"";position:absolute;top:16px;left:calc(50% + 20px);width:calc(100% - 36px);border-top:2px solid #d5dbd8;}
         .rb-engine-stage.page-active{background:#e8f1eb;}.rb-engine-stage:not(:disabled):hover{background:#eef3ee;}.rb-engine-stage:focus-visible{outline:2px solid #17634d;}.rb-engine-stage:disabled{cursor:default;opacity:.75;}.rb-engine-stage.done::after{border-color:#17634d;}
         .rb-engine-node{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#e9eeeb;color:#65756c;font-weight:600;}
         .rb-engine-stage.done .rb-engine-node,.rb-engine-stage.running .rb-engine-node{background:#17634d;color:white;}
         .rb-engine-stage.running .rb-engine-node{box-shadow:0 0 0 4px #dcebe4;}
         .rb-engine-stage small{font-size:.8rem;color:#65756c;}
         .rb-engine-stage.done small,.rb-engine-stage.running small{color:#17634d;}
         .rb-engine-stage.attention small{color:#b42318;}
         .rb-engine-activity{border-top:1px solid #e5e9e6;padding-top:7px;font-size:.85rem;color:#52645b;}
         @media(max-width:767px){.rb-engine-track{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:12px}.rb-engine-stage:nth-child(3)::after{display:none;}}
        .rb-flow-step.active {background:#e0eee5;color:#17634d;}
        .rb-flow-step.active .rb-flow-icon {background:#17634d;color:white;}
        .rb-flow-step small {font-size:.7rem;min-height:1em;}
        .rb-flow-step:disabled {opacity:.6;}
        .rb-flow-step:not(:last-child)::after {content:"→";position:absolute;right:-10px;top:18px;color:#9baaa1;}
        .rb-main .rb-workflow {flex-shrink:0;}
        .rb-main .rb-workflow .card-body {padding:10px 12px!important;}
        .rb-workflow-heading {display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:.9rem;margin-bottom:6px;}
        .rb-workflow .rb-flow {padding:0;gap:12px;text-align:left;}
        .rb-workflow .rb-flow-step {flex-direction:row;justify-content:flex-start;gap:8px;padding:7px 8px;min-height:44px;text-align:left;}
        .rb-workflow .rb-flow-icon {width:28px;height:28px;flex-shrink:0;font-size:.9rem;}
        .rb-flow-label {display:flex;flex-direction:column;min-width:0;line-height:1.2;}
        .rb-flow-label strong {font-size:.875rem;font-weight:600;}
        .rb-flow-label small {font-size:.75rem;min-height:0;margin-top:2px;}
        .rb-workflow .rb-flow-step:not(:last-child)::after {right:-11px;top:50%;transform:translateY(-50%);}
        .rb-workflow .rb-flow-step:not(:disabled):hover {background:#eef3ee;}
        .rb-workflow .rb-flow-step.active:hover {background:#e0eee5;}
        .rb-workflow .rb-flow-step:focus-visible {outline:2px solid #176b54;outline-offset:2px;}
        @media(max-width:767px){.rb-workflow .rb-flow {grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;}.rb-workflow .rb-flow-step::after {display:none;}}
        .rb-flow-icon {display:grid;place-items:center;width:36px;height:36px;background:#e5efe8;color:#17634d;border-radius:50%;font-size:1.1rem;}
        @media(max-width:767px){.rb-kpis {grid-template-columns:repeat(2,minmax(0,1fr));}.rb-flow {grid-template-columns:repeat(2,minmax(0,1fr));}}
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
          .rb-campaigns {display:flex;flex-direction:column;justify-content:flex-start;gap:12px;align-items:stretch;}
          .rb-campaigns> :not(.rb-create):not(.rb-recent):not(.rb-campaign-list) {grid-column:1/-1;margin-bottom:0!important;}
          .rb-campaigns>.rb-create,.rb-campaigns>.rb-recent {min-height:0;flex-shrink:0;overflow:visible;}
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
