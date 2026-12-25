import test from "node:test";
import assert from "node:assert/strict";
import {videoSuggestions} from "./video-suggestions.mjs";
const channelId="UC"+"a".repeat(22);
test("improves what it can and keeps the owner's own words",()=>{
 const before={title:"Login Page #html #bootstrap",description:"Learn to build it.",tags:["login"]};
 const {items,improved}=videoSuggestions(before,{channelId,searchTerms:["bootstrap login"],comments:0,averagePercent:20});
 assert.equal(improved.title,"Login Page");assert.ok(improved.description.startsWith("Learn to build it."));
 assert.ok(improved.description.includes("#html #bootstrap")&&improved.description.includes("sub_confirmation=1")&&improved.description.includes("?"));
 assert.deepEqual(improved.tags,["login","bootstrap login"]);assert.equal(before.tags.length,1);
 for(const goal of ["views","likes","subscribers"])assert.ok(items.some(i=>i.goal===goal&&i.auto),goal);
});
test("a second look finds nothing more to change",()=>{
 const {improved}=videoSuggestions({title:"Login Page #html",description:"Short.",tags:[]},{channelId});
 assert.deepEqual(videoSuggestions(improved,{channelId}).improved,improved);
});
test("Shorts keep their hashtag and full descriptions are left alone",()=>{
 assert.equal(videoSuggestions({title:"Logo #Shorts",description:"?",tags:[]}).improved.title,"Logo #Shorts");
 const description="æ".repeat(2499),result=videoSuggestions({title:"T",description,tags:[]},{channelId});
 assert.equal(result.improved.description,description);assert.ok(!result.items.some(i=>i.auto));
});
