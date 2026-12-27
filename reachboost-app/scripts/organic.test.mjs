import { test } from "node:test";
import assert from "node:assert/strict";
import { uploads, draft, dayFor } from "../app/lib/organic.ts";

test("uploads page filters private, unlisted and unrelated videos, preserves missing counts", async()=>{
  const channel = "UC"+"a".repeat(22);
  const ids = ["a","b","c","d"].map(x=>x.repeat(11));
  const result = await uploads(channel,"older","key",async url=>{
    if (url.pathname.endsWith("playlistItems")) {
      assert.equal(url.searchParams.get("pageToken"),"older");
      return Response.json({items:ids.map(videoId=>({contentDetails:{videoId}})),nextPageToken:"more"});
    }
    return Response.json({items:ids.map((id,i)=>({id,snippet:{channelId:i===3?"other":channel,title:"Example"},
      status:{privacyStatus:["public","unlisted","private","public"][i]},statistics:{viewCount:"0"}}))});
  });
  assert.deepEqual(result,{next:"more",videos:[{id:ids[0],title:"Example",views:0,likes:null}]});
  assert.ok(draft(result.videos[0],"readers").includes("watch?v="+ids[0]));
});
test("a refused API request is not an empty library",async()=>{
  await assert.rejects(uploads("UCa","","k",async()=>new Response("",{status:403})));
});
test("plans never put two uploads on one day",()=>{
  for(const n of [1,5,7,50,101]) {
    const days = Array.from({length:n},(_,i)=>dayFor(i,n,7));
    assert.equal(new Set(days).size,n);
    assert.ok(days.at(-1)<=Math.max(7,n));
  }
});
