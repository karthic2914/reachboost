const stop=new Set("the and for with from this that your about are how what was were will can you our their have has into using use video watch subscribe channel https http www com".split(" "));
export function words(value){return (String(value||"").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu)||[]).map(x=>x.replace(/[.-]+$/g,"")).filter(x=>x.length>=2&&!stop.has(x));}
export function keywordIntelligence({title="",description="",tags=[],topic="",searches=[]}){
 const candidates=new Map();
 function add(phrase,source,weight){if(!phrase||phrase.length>100)return;const old=candidates.get(phrase)||{phrase,score:0,sources:[]};if(!old.sources.includes(source)){old.sources.push(source);old.score+=weight;}candidates.set(phrase,old);}
 for(const [source,value,weight] of [["title",title,5],["topic",topic,4],["description",description.slice(0,3000),1],...tags.slice(0,30).map(t=>["tag",t,6])]){
 const tokens=words(value).slice(0,150);
 if(source==="tag"||source==="topic"||source==="title")add(tokens.slice(0,8).join(" "),source,weight+2);
 for(let i=0;i<tokens.length;i++)for(let n=1;n<=3&&i+n<=tokens.length;n++)add(tokens.slice(i,i+n).join(" "),source,weight+(n===2?2:n===3?1:0));
 }
 // What viewers really typed counts for more than anything guessed from the text.
 for(const term of searches.slice(0,10))add(words(term).slice(0,8).join(" "),"viewer search",14);
 const ranked=[...candidates.values()].sort((a,b)=>b.score-a.score||a.phrase.localeCompare(b.phrase)).slice(0,40);
 const queries=[];for(const item of ranked){if(item.phrase.split(" ").length<2)continue;const tokens=new Set(words(item.phrase));if(queries.some(q=>{const other=new Set(words(q));return [...tokens].every(t=>other.has(t))||[...other].every(t=>tokens.has(t));}))continue;queries.push(item.phrase);if(queries.length===3)break;}
 if(!queries.length&&ranked.length)queries.push(ranked[0].phrase);
 return {ranked,queries,method:"Metadata relevance heuristic; not search volume or keyword difficulty"};
}
// Public sources are independently bounded; a throttled provider does not stop the others.
export async function discoverAudience(queries,ranked,fetcher=fetch,now=Date.now(),subject=""){
 const cutoff=now-90*86400000, candidates=new Map(),sources=[];
 const target=subject||ranked.slice(0,5).map(x=>x.phrase).join(" ");
 const tasks=[];
 for(const query of [...new Set(queries)].slice(0,3)){
  for(const source of ["Hacker News","Stack Overflow"]){
   const url=new URL(source==="Hacker News"?"https://hn.algolia.com/api/v1/search":"https://api.stackexchange.com/2.3/search/advanced");
   url.search=new URLSearchParams(source==="Hacker News"?{query,tags:"story",hitsPerPage:"30",numericFilters:"created_at_i>"+Math.floor(cutoff/1000)}:{site:"stackoverflow",q:query,fromdate:String(Math.floor(cutoff/1000)),sort:"relevance",pagesize:"30"}).toString();
   tasks.push({source,query,url});
  }
 }
 const tags=devTags(target);
 for(const tag of tags.slice(0,2)){
  const url=new URL("https://dev.to/api/articles");url.search=new URLSearchParams({tag,top:"30",per_page:"50"}).toString();
  tasks.push({source:"DEV Community",query:tag,url});
 }
 const groups=new Map();
 for(const task of tasks){if(!groups.has(task.source))groups.set(task.source,[]);groups.get(task.source).push(task);}
 await Promise.all([...groups.values()].map(async group=>{
  for(const task of group){
   try{
    const res=await fetcher(task.url,{headers:{"User-Agent":"ReachBoost/3 public topic research"},signal:AbortSignal.timeout(7000)});
    if(!res.ok){sources.push({source:task.source,query:task.query,status:"unavailable",httpStatus:res.status});if(res.status===429)break;continue;}
    const data=await res.json();
    const rows=task.source==="Hacker News"?(Array.isArray(data.hits)?data.hits:[]).filter(h=>/^\d+$/.test(h.objectID||"")).map(h=>({title:h.title,url:"https://news.ycombinator.com/item?id="+h.objectID,date:h.created_at,points:h.points||0,comments:h.num_comments||0,tags:[]})):
     task.source==="Stack Overflow"?(Array.isArray(data.items)?data.items:[]).filter(h=>Number.isSafeInteger(h.question_id)).map(h=>({title:h.title,url:"https://stackoverflow.com/questions/"+h.question_id,date:new Date(h.creation_date*1000).toISOString(),points:h.score||0,comments:h.answer_count||0,tags:h.tags||[]})):
     (Array.isArray(data)?data:[]).map(h=>({title:h.title,url:h.url,date:h.published_at,points:h.public_reactions_count||0,comments:h.comments_count||0,tags:h.tag_list||[]}));
    let matched=0;
    for(const row of rows){
     const age=now-Date.parse(row.date), fit=audienceFit(target,row.title);
     if(!researchPlatform(row.url)||!fit||!Number.isFinite(age)||age<0||Date.parse(row.date)<cutoff)continue;
     matched++;
     const score=Math.min(100,Math.round(80*fit+15*(1-age/(90*86400000))+5*Math.min(1,Math.log1p(Math.max(0,row.comments))/4)));
     const candidate={...row,platform:task.source,relevance:fit,score,matchedTerms:[...topicTerms(row.title)].filter(t=>topicTerms(target).has(t)),matchedQuery:task.query,publicationAuthorized:false,distributionMode:"research_only"};
     if(!candidates.has(row.url)||candidates.get(row.url).score<score)candidates.set(row.url,candidate);
    }
    sources.push({source:task.source,query:task.query,status:"ok",returned:rows.length,matched});
    if(data.backoff||data.quota_remaining===0)break;
   }catch{sources.push({source:task.source,query:task.query,status:"unavailable"});}
  }
 }));
 const opportunities=[...candidates.values()].sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url)).slice(0,30);
 return {opportunities,sources,checkedAt:new Date(now).toISOString(),status:!sources.some(s=>s.status==="ok")?"unavailable":sources.length<tasks.length||sources.some(s=>s.status!=="ok")?"partial":"ready",segments:[...groups.keys()].map(platform=>({platform,matchingDiscussions:opportunities.filter(o=>o.platform===platform).length})),scope:"Public topic research only; no audience identities or posting permission"};
}

export function devTags(title){
 const t=String(title||"").toLowerCase(), tags=[];
 if(/\b(ai|chatgpt|claude|copilot|codex)\b/.test(t))tags.push("ai");
 for(const tag of ["javascript","typescript","react","angular","vue","python","docker","kubernetes","azure","aws","devops","css","html","seo","git","linux","nextjs"]){if(new RegExp("\\b"+tag+"\\b").test(t))tags.push(tag);}
 if(/\b(app|coding|programming|developer|debug\w*)\b/.test(t))tags.push("programming");
 return [...new Set(tags)];
}

export function researchPlatform(value){
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
  if(u.hostname==="news.ycombinator.com"&&u.pathname==="/item"&&/^\d+$/.test(u.searchParams.get("id")||""))return "Hacker News";
  if(u.hostname==="stackoverflow.com"&&/^\/questions\/\d+$/.test(u.pathname))return "Stack Overflow";
  if(u.hostname==="dev.to"&&/^\/[\w-]+\/[\w-]+$/.test(u.pathname)&&!u.search&&!u.hash)return "DEV Community";
 }catch{}return null;
}

// Require overlap in the visible titles. Tags can help discovery but cannot
// independently qualify a result. Prefer showing nothing to a weak match.
const generic=new Set("in to on of is as it at do no by an or my we be me us up so if all out its new old back learn basic best web simple easy method guide part tutorial shorts episode intro introduction complete step steps vs refused down error problem help tips explained essential get make start create".split(" "));
export function topicTerms(title){
 return new Set(words(title).filter(t=>!generic.has(t)&&!/^\d+$/.test(t)));
}
const incident=/\b(?:outage|breach|incident|downtime|compromised|unavailable|offline|down)\b/i;
export function relevance(title,candidate){
 if(typeof candidate!=="string"||incident.test(candidate)!==incident.test(title))return 0;
 const a=topicTerms(title),b=topicTerms(candidate);
 const shared=[...a].filter(t=>b.has(t)).length;
 if(shared<2)return 0;
 const score=2*shared/(a.size+b.size);
 return score>=0.4?score:0;
}

// Audience research allows a clearly matching problem or tool pair even when
// the video's title lists several tools. Never relax incident-topic safety.
export function audienceFit(title,candidate){
 if(typeof candidate!=="string"||incident.test(candidate)!==incident.test(title))return 0;
 const strict=relevance(title,candidate);if(strict)return Math.max(.65,strict);
 const a=topicTerms(title),b=topicTerms(candidate), shared=[...a].filter(t=>b.has(t));
 const tools=["chatgpt","claude","copilot","codex","cursor","gemini","v0"];
 const coding=/(?:\b(?:app|coding|code|programming|developer\w*|debug\w*)\b)/i;
 const ai=/(?:\b(?:ai|chatgpt|claude|copilot|codex|cursor|gemini|v0)\b)/i;
 if(ai.test(title)&&coding.test(title)&&ai.test(candidate)&&coding.test(candidate)){
  const sameTool=tools.some(t=>a.has(t)&&b.has(t));
  const generalAI=a.has("ai")&&b.has("ai");
  if(sameTool||generalAI)return sameTool ? .78 : .66;
 }
 const broad=new Set(["ai","app","code","coding","tools","tool","build","real","development","developer","programming","hosting","html","web"]);
 const specific=shared.filter(t=>!broad.has(t));
 return specific.length>=2 ? .62 : 0;
}

export function bestDiscussion(title,items){
 let best=null,high=0;
 for(const d of Array.isArray(items)?items:[]){
  if(typeof d?.url!=="string"||!/^https:\/\/(?:news\.ycombinator\.com\/item\?id=|stackoverflow\.com\/questions\/)\d+$/.test(d.url))continue;
  const score=relevance(title,d.title);
  if(score>high){best={title:d.title,url:d.url};high=score;}
 }
 return best;
}

