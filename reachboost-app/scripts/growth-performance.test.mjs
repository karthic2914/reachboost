import test from "node:test";
import assert from "node:assert/strict";
import {audienceFit,discoverAudience} from "./growth-intelligence.mjs";
import {audienceQueries,rankResearch} from "./audience-strategy.mjs";
import {checkReferral,growthPerformance} from "./growth-performance.mjs";
const now=Date.parse("2026-12-27T12:00:00Z"), title="How to Build and Debug a Real App with AI: ChatGPT, v0, Claude, Copilot and Codex";
test("specific tool and AI coding research survives all filters; unrelated incident cannot",()=>{
 assert.ok(audienceFit(title,"Debugging code with Claude")>0);
 assert.ok(audienceFit(title,"AI coding assistants for developers")>0);
 assert.equal(audienceFit(title,"AI code security breach"),0);
 assert.equal(audienceFit(title,"AI image generation"),0);
 assert.ok(!audienceQueries("Debugging code with ChatGPT").join(" ").includes("copilot"));
});
test("independent DEV source survives HN outage and Stack Overflow rate limit",async()=>{
 const response=await discoverAudience(audienceQueries(title),[{phrase:title}],async url=>{
  if(url.hostname==="hn.algolia.com")return new Response("",{status:503});
  if(url.hostname==="api.stackexchange.com")return new Response("",{status:429});
  return Response.json([{title:"Debugging code with Claude",url:"https://dev.to/person/debugging-code",published_at:new Date(now-3600000).toISOString(),comments_count:4},{title:"AI image generator",url:"https://dev.to/person/image",published_at:new Date(now).toISOString()}]);
 },now,title);
 assert.equal(response.status,"partial");assert.equal(response.opportunities.length,1);
 assert.equal(response.opportunities[0].publicationAuthorized,false);
 assert.equal(rankResearch(title,response.opportunities,now)[0].platform,"DEV Community");
});
test("referral probes are HEAD only and validate the destination",async()=>{
 const input={base:"https://example.com",slug:"abcdef123456",destination:"https://youtube.com/watch?v=123",now};
 const ok=await checkReferral({...input,fetcher:async (url,options)=>{
  assert.equal(options.method,"HEAD");assert.equal(options.redirect,"manual");assert.equal(url.pathname,"/r/abcdef123456");
  return new Response(null,{status:302,headers:{location:input.destination}});
 }});
 assert.equal(ok.status,"redirect_ok");
 assert.equal((await checkReferral({...input,fetcher:async()=>new Response(null,{status:404})})).status,"redirect_failed");
});
test("multi-metric progress distinguishes missing data and completed 48h zero clicks",()=>{
 const result=growthPerformance({now,goals:[{metric:"views",baseline:"10",latest:"15",target:"20"},{metric:"likes",baseline:0,latest:0,target:5},{metric:"subscribers",baseline:null,latest:10,target:5}],promotions:[{status:"published",tracking_enabled:true,published_at:new Date(now-172800000).toISOString(),referral_48h:"0"}],analytics:{organicGrowth:{engagement:[["2026-12-20",2,0,1,0]]},viewGrowthDiagnosis:{views:20,averagePercentage:4}}});
 assert.equal(result.metrics[0].remaining,15);assert.equal(result.metrics[2].change,null);assert.equal(result.referralRequests,0);assert.equal(result.conversion.subscribersGained,1);assert.equal(result.conversion.comments,0);
 assert.ok(result.actions.some(a=>a.text.includes("Small sample")));
 assert.equal(growthPerformance({now,promotions:[]}).referralRequests,null);
 assert.equal(growthPerformance({now}).conversion.likes,null);
});
