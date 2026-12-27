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
export async function discoverAudience(queries,ranked,fetcher=fetch,now=Date.now(),subject=""){
 const cutoff=Math.floor(now/1000)-90*86400;
 const terms=new Set(ranked.slice(0,15).flatMap(x=>words(x.phrase)));
 const tasks=[];
 for(const query of queries.slice(0,3)){
 for(const source of ["Hacker News","Stack Overflow"]){
 const url=new URL(source==="Hacker News"?"https://hn.algolia.com/api/v1/search":"https://api.stackexchange.com/2.3/search/advanced");
 url.search=new URLSearchParams(source==="Hacker News"?{query,tags:"story",hitsPerPage:"20",numericFilters:"created_at_i>"+cutoff}:{site:"stackoverflow",q:query,fromdate:String(cutoff),sort:"relevance",pagesize:"20"}).toString();
 tasks.push({source,query,url});
 }}
 const candidates=new Map(),sources=[];
 for(const task of tasks){
 try{
 const res=await fetcher(task.url,{signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error("Unavailable");const data=await res.json();
 const rows=task.source==="Hacker News"?(data.hits||[]).filter(h=>/^\d+$/.test(h.objectID||"")).map(h=>({title:h.title,url:"https://news.ycombinator.com/item?id="+h.objectID,date:h.created_at,points:h.points||0,comments:h.num_comments||0,tags:[]})):(data.items||[]).filter(h=>Number.isSafeInteger(h.question_id)).map(h=>({title:h.title,url:"https://stackoverflow.com/questions/"+h.question_id,date:new Date(h.creation_date*1000).toISOString(),points:h.score||0,comments:h.answer_count||0,tags:h.tags||[]}));
 sources.push({source:task.source,query:task.query,status:"ok",returned:rows.length});
 for(const row of rows){if(!row.title||!Number.isFinite(Date.parse(row.date))||Date.parse(row.date)<cutoff*1000)continue;const tokens=new Set(words(row.title+" "+row.tags.join(" ")));const matched=[...terms].filter(t=>tokens.has(t));const queryTerms=words(task.query);const coverage=queryTerms.filter(t=>tokens.has(t)).length/Math.max(1,queryTerms.length);const subjectTerms=topicTerms(subject); const specificMatch=[...subjectTerms].some(t=>tokens.has(t)&&!["ai","app","tools","code","coding","build","real"].includes(t)); const aiCodingMatch=/\bai\b/i.test(subject)&&/\b(?:app|coding|code|debug\w*)\b/i.test(subject)&&tokens.has("ai")&&["coding","code","developer","programming"].some(t=>tokens.has(t)); if(coverage<0.6||(!matched.length&&!specificMatch&&!aiCodingMatch)|| (subject&&!relevance(subject,row.title)&&!specificMatch&&!aiCodingMatch))continue;const coveragePercent=Math.round(100*coverage);const score=Math.min(100,Math.round(coveragePercent*0.85+Math.min(15,Math.log1p(Math.max(0,row.points)+Math.max(0,row.comments))*3)));const candidate={...row,platform:task.source,relevance:coveragePercent/100,score,matchedTerms:matched,matchedQuery:task.query,publicationAuthorized:false,distributionMode:"research_only"};if(!candidates.has(row.url)||candidates.get(row.url).score<score)candidates.set(row.url,candidate);}
 if(data.backoff||data.quota_remaining===0)break;
 }catch{sources.push({source:task.source,query:task.query,status:"unavailable"});}
 }
 const opportunities=[...candidates.values()].sort((a,b)=>b.score-a.score).slice(0,30);
 return {opportunities,sources,checkedAt:new Date(now).toISOString(),status:!sources.some(s=>s.status==="ok")?"unavailable":sources.length<tasks.length||sources.some(s=>s.status!=="ok")?"partial":"ready",segments:["Hacker News","Stack Overflow"].map(platform=>({platform,matchingDiscussions:opportunities.filter(o=>o.platform===platform).length})),scope:"Public technical discussions; not verified individual audiences or permission to post"};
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

export function bestDiscussion(title,items){
 let best=null,high=0;
 for(const d of Array.isArray(items)?items:[]){
  if(typeof d?.url!=="string"||!/^https:\/\/(?:news\.ycombinator\.com\/item\?id=|stackoverflow\.com\/questions\/)\d+$/.test(d.url))continue;
  const score=relevance(title,d.title);
  if(score>high){best={title:d.title,url:d.url};high=score;}
 }
 return best;
}
