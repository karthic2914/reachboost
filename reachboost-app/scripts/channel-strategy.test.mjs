import test from "node:test";
import assert from "node:assert/strict";
import {selectDistribution} from "./distribution-selector.mjs";
import {acquisitionEffectiveness,chooseVariant,fits} from "./acquisition-effectiveness.mjs";
const now=Date.parse("2026-12-25T12:00:00Z"),daysAgo=d=>new Date(now-d*86400000).toISOString();
const accounts=[{id:"1",channel:"LinkedIn",token_expires_at:"2027-06-01"},{id:"1",channel:"Bluesky"},{id:"2",channel:"Mastodon"}];
const variants=["one","two","three"].map(commentary=>({title:"t",commentary}));
const policy={destinations:accounts.map(a=>({channel:a.channel,accountId:a.id})),variants,expires_at:"2026-12-30",revoked_at:null};
let id=0;
const post=(channel,account,commentary,days,clicks,extra={})=>({id:++id,channel,[channel==="LinkedIn"?"account_id":"channel_account_id"]:account,commentary,status:"published",tracking_enabled:true,published_at:daysAgo(days),referral_48h:clicks,...extra});
const pick=(promotions,extra={})=>selectDistribution({accounts,policy,promotions,platform:"Website",trackingReady:true,now,...extra});
test("tries every approved place before repeating one",()=>{
 assert.equal(pick([]).selected.key,"Bluesky:1");
 assert.equal(pick([post("Bluesky","1","one",9,50)]).selected.key,"LinkedIn:1");
 assert.equal(pick([post("Bluesky","1","one",9,50),post("LinkedIn","1","one",7,5)]).selected.key,"Mastodon:2");
});
test("then favours the place with the most clicks per post",()=>{
 const r=pick([post("Bluesky","1","one",9,3),post("LinkedIn","1","one",7,12),post("Mastodon","2","one",5,1)]);
 assert.equal(r.selected.key,"LinkedIn:1");assert.equal(r.state,"favouring_best_place");
});
test("the same account number on two channels is not mixed up",()=>assert.equal(pick([post("Bluesky","1","one",9,4)]).candidates.find(c=>c.key==="LinkedIn:1").experiments,0));
test("one quiet post is not a failure, two are, and posting switches away",()=>{
 const quiet=[post("Bluesky","1","one",9,0)];
 assert.equal(pick(quiet).candidates.find(c=>c.channel==="Bluesky").verdict,"weak");
 const r=pick([...quiet,post("Bluesky","1","two",6,0),post("LinkedIn","1","one",8,2),post("Mastodon","2","one",4,1)]);
 assert.deepEqual(r.stopped,["Bluesky:1"]);assert.equal(r.selected.key,"LinkedIn:1");
});
test("a clearly weaker place is dropped only with enough evidence",()=>{
 const verdictOf=(best)=>pick([post("Bluesky","1","one",9,1),post("Bluesky","1","two",6,1),post("LinkedIn","1","one",8,best)]).candidates.find(c=>c.channel==="Bluesky").verdict;
 assert.equal(verdictOf(9),"working");assert.equal(verdictOf(20),"unsuccessful");
});
test("stops completely when every place has failed",()=>{
 const r=pick(accounts.flatMap(a=>[post(a.channel,a.id,"one",12,0),post(a.channel,a.id,"two",8,0)]));
 assert.equal(r.selected,null);assert.equal(r.state,"all_places_unsuccessful");
});
test("never posts twice within a day, or while one is unresolved",()=>{
 assert.equal(pick([post("Bluesky","1","one",.5,0)]).state,"campaign_cooldown");
 assert.equal(pick([post("Bluesky","1","one",9,0,{status:"uncertain"})]).selected,null);
});
test("a failed post pauses only its own place",()=>{
 const r=pick([post("Bluesky","1","one",9,0,{status:"failed"})]);
 assert.equal(r.selected.key,"LinkedIn:1");assert.equal(r.candidates.find(c=>c.channel==="Bluesky").reason,"failed post needs review");
});
test("disconnected accounts and expired plans are never used",()=>{
 assert.equal(pick([],{accounts:[{...accounts[1],disabled_at:"2026-12-24"}]}).selected,null);
 assert.equal(pick([],{policy:{...policy,expires_at:"2026-12-24"}}).state,"no_active_plan");
});
test("at most three posts per place",()=>assert.equal(pick([1,2,3].map(n=>post("Bluesky","1",variants[n-1].commentary,n*4,9))).candidates.find(c=>c.channel==="Bluesky").reason,"post limit reached"));
test("a message that worked elsewhere goes first",()=>{
 const actions=[post("LinkedIn","1","two",9,14),post("LinkedIn","1","one",6,0)];
 assert.equal(chooseVariant(variants,actions,acquisitionEffectiveness(actions,now),{channel:"Bluesky",accountId:"1"}).variant.commentary,"two");
});
test("message length counts visible characters",()=>{
 assert.ok(fits("Bluesky","👩‍💻".repeat(300)));assert.ok(!fits("Bluesky","a".repeat(301)));
});
test("communities are compared but never chosen for automatic posting",()=>{
 const community={id:99,channel:"Community",place_name:"r/webdev",commentary:"",status:"published",tracking_enabled:true,published_at:daysAgo(5),referral_48h:41};
 assert.equal(acquisitionEffectiveness([community],now).sources[0].key,"Community:r/webdev");
 assert.ok(!pick([community]).candidates.some(c=>c.channel==="Community"));
});
