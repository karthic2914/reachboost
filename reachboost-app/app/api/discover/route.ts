import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const topic = new URL(request.url)
    .searchParams.get("topic")?.trim();

  if (!topic || topic.length > 200) {
    return NextResponse.json(
      { error: "Enter a valid topic." },
      { status: 400 }
    );
  }

  const query = encodeURIComponent(topic);

  const opportunities = [
    {
      platform: "Reddit",
      audience: "Niche communities",
      url: `https://www.reddit.com/search/?q=${query}`
    },
    {
      platform: "LinkedIn",
      audience: "Technology professionals",
      url: `https://www.linkedin.com/search/results/content/?keywords=${query}`
    },
    {
      platform: "Facebook",
      audience: "Interest-based groups",
      url: `https://www.facebook.com/search/groups/?q=${query}`
    },
    {
      platform: "DEV Community",
      audience: "Software developers",
      url: `https://dev.to/search?q=${query}`
    },
    {
      platform: "YouTube",
      audience: "Video content viewers",
      url: `https://www.youtube.com/results?search_query=${query}`
    },
    {
      platform: "Hacker News",
      audience: "Technology enthusiasts",
      url: `https://hn.algolia.com/?q=${query}`
    }
  ];

  const stop = new Set(["the","and","for","with","from","this","that","your","about","are","how","what","tools"]);
  const terms = [...new Set((topic.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]).filter(t=>!stop.has(t)))].slice(0,8);
  const queries = [...new Set([terms.slice(0,3).join(" "),terms.slice(-3).join(" ")].filter(Boolean))];
  if (!queries.length) queries.push(topic);
  const cutoff = Math.floor(Date.now()/1000)-90*86400;
  type Candidate = {id:string;title:string;platform:string;url:string;points:number;comments:number;date:string;tags?:string[]};
  const tasks = queries.flatMap(q=>[
    (async ():Promise<Candidate[]>=>{
      const u=new URL("https://hn.algolia.com/api/v1/search");
      u.search=new URLSearchParams({query:q,tags:"story",hitsPerPage:"30",numericFilters:"created_at_i>"+cutoff}).toString();
      const res=await fetch(u,{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error("Hacker News unavailable");
      const data=await res.json();
      return (data.hits||[]).filter((h:{objectID:string;title:string})=>h.title&&/^\d+$/.test(h.objectID)).map((h:{objectID:string;title:string;points:number;num_comments:number;created_at:string})=>({id:"hn-"+h.objectID,title:h.title,platform:"Hacker News",url:"https://news.ycombinator.com/item?id="+h.objectID,points:h.points||0,comments:h.num_comments||0,date:h.created_at}));
    })(),
    (async ():Promise<Candidate[]>=>{
      const u=new URL("https://api.stackexchange.com/2.3/search/advanced");
      u.search=new URLSearchParams({site:"stackoverflow",q,fromdate:String(cutoff),sort:"relevance",pagesize:"30"}).toString();
      const res=await fetch(u,{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error("Stack Overflow unavailable");
      const data=await res.json();
      return (data.items||[]).filter((h:{question_id:number;title:string})=>h.title&&Number.isSafeInteger(h.question_id)).map((h:{question_id:number;title:string;score:number;answer_count:number;creation_date:number;tags:string[]})=>({id:"so-"+h.question_id,title:h.title,platform:"Stack Overflow",url:"https://stackoverflow.com/questions/"+h.question_id,points:h.score||0,comments:h.answer_count||0,date:new Date(h.creation_date*1000).toISOString(),tags:h.tags||[]}));
    })()
  ]);
  const sources=await Promise.allSettled(tasks);
  const unique=new Map<string,Candidate>();
  for(const source of sources)if(source.status==="fulfilled")for(const item of source.value)unique.set(item.id,item);
  const results=[...unique.values()].map(h=>{
    const words=new Set((h.title+" "+(h.tags||[]).join(" ")).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]);
    const matchedTerms=terms.filter(t=>words.has(t));
    return {...h,matchedTerms,relevance:terms.length?matchedTerms.length/terms.length:0,publicationAuthorized:false,distributionMode:"research_only"};
  }).filter(h=>h.relevance>=0.5&&Date.parse(h.date)>=cutoff*1000).sort((a,b)=>b.relevance-a.relevance||Math.log1p(Math.max(0,b.points)+b.comments)-Math.log1p(Math.max(0,a.points)+a.comments)).slice(0,15);
  return NextResponse.json({topic,results,opportunities,warning:sources.some(s=>s.status==="rejected")?"Some discovery requests were unavailable.":undefined});
}
