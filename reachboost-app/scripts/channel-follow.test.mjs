import test from "node:test";
import assert from "node:assert/strict";
import {latestVideos} from "./channel-follow.mjs";
import {collectOwnerAnalytics} from "./youtube-owner-analytics.mjs";
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
const item=(id,privacyStatus="public")=>({contentDetails:{videoId:id},status:{privacyStatus},snippet:{title:"Video "+id}});
test("only public videos are followed",async()=>{
 let asked;const videos=await latestVideos("UC"+"b".repeat(22),{key:"k",fetcher:async u=>{asked=u;return reply({items:[item("aaaaaaaaaaa"),item("bbbbbbbbbbb","private"),item("ccccccccccc","unlisted")]});}});
 assert.deepEqual(videos.map(v=>v.id),["aaaaaaaaaaa"]);assert.equal(asked.searchParams.get("playlistId"),"UU"+"b".repeat(22));
});
test("an empty channel is not an error, a refusal is",async()=>{
 assert.deepEqual(await latestVideos("UCx",{fetcher:async()=>reply({},404)}),[]);
 await assert.rejects(latestVideos("UCx",{fetcher:async()=>reply({},403)}),/refused/);
});
test("analytics that failed completely are marked unavailable, so they are retried soon",async()=>{
 const {createCipheriv}=await import("node:crypto"),key="ab".repeat(32),iv=Buffer.alloc(12),c=createCipheriv("aes-256-gcm",Buffer.from(key,"hex"),iv),text=Buffer.concat([c.update("rt"),c.final()]);
 const client={query:async()=>({rows:[{encrypted_refresh_token:[iv,c.getAuthTag(),text].map(b=>b.toString("hex")).join(":")}]})};
 const fetcher=async u=>{const h=String(u);return h.includes("token")?reply({access_token:"a"}):h.includes("channels")?reply({items:[{id:"UC1"}]}):reply({},403);};
 assert.equal((await collectOwnerAnalytics({client,channelId:"UC1",videoId:"v",fetcher,env:{LINKEDIN_TOKEN_ENCRYPTION_KEY:key,YOUTUBE_CLIENT_ID:"i",YOUTUBE_CLIENT_SECRET:"s"}})).status,"unavailable");
});
test("real viewer searches outrank guesses from the title",async()=>{
 const {keywordIntelligence}=await import("./growth-intelligence.mjs"),base={title:"ChatGPT vs Copilot building an app",topic:"AI tools",tags:["coding"]};
 assert.equal(keywordIntelligence({...base,searches:["best ai debugging tool"]}).queries[0],"best ai debugging tool");
 assert.ok(!keywordIntelligence(base).ranked.some(k=>k.sources.includes("viewer search")));
});
