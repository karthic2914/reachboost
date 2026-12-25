import test from "node:test";
import assert from "node:assert/strict";
import {compare,nextStep,viewsAt,FINAL_STEP} from "./metadata-optimizer.mjs";
const DAY=86400000,t0=Date.parse("2026-12-01T00:00:00Z"),iso=t=>new Date(t).toISOString();
/** Hourly readings with a chosen number of views per day in each 7-day block. */
const readings=(...rates)=>{const rows=[];let v=100;rates.forEach((r,b)=>{for(let h=0;h<168;h++){rows.push({recorded_at:iso(t0+(b*7*24+h)*3600000),views:Math.round(v)});v+=r/24;}});rows.push({recorded_at:iso(t0+rates.length*7*DAY),views:Math.round(v)});return rows;};
const plan={days:7,original_snippet:{title:"Original"},variants:[{title:"A"},{title:"B"}]};
const applied=(step,day)=>({plan_step:step,status:"applied",applied_at:iso(t0+day*DAY)});
test("waits for a full week of the original title first",()=>{
 assert.equal(nextStep({plan,actions:[],readings:readings(10).slice(0,48),now:t0+2*DAY}).reason,"baseline");
 assert.deepEqual(nextStep({plan,actions:[],readings:readings(10),now:t0+7*DAY}),{type:"apply",step:0});
});
test("each title gets its full time before the next",()=>{
 const r=readings(10,10,10);
 assert.equal(nextStep({plan,actions:[applied(0,7)],readings:r,now:t0+13*DAY}).type,"wait");
 assert.deepEqual(nextStep({plan,actions:[applied(0,7)],readings:r,now:t0+14*DAY}),{type:"apply",step:1});
});
const decide=(r,extra={})=>nextStep({plan,actions:[applied(0,7),applied(1,14)],readings:r,now:t0+21*DAY,...extra});
test("keeps a title only when it clearly wins",()=>{assert.equal(decide(readings(10,12,30)).result.winner,1);assert.equal(decide(readings(10,12,11)).result.winner,null);});
test("a handful of views never decides anything",()=>{const {result}=decide(readings(.5,1,2));assert.equal(result.winner,null);assert.equal(result.variants[1].verdict,"too_few_views");});
test("a promotion during the test makes that result inconclusive",()=>{const {result}=decide(readings(10,12,60),{promotedAt:[iso(t0+16*DAY)]});assert.equal(result.winner,null);assert.equal(result.variants[1].verdict,"mixed_with_promotion");});
test("missing readings are unknown, not zero",()=>{const r=readings(10,10,10).filter(x=>Date.parse(x.recorded_at)<t0+8*DAY||Date.parse(x.recorded_at)>t0+12*DAY);assert.equal(viewsAt(r,t0+10*DAY),null);assert.equal(compare(null,50),"unknown");});
test("an edit made elsewhere stops the test",()=>assert.equal(nextStep({plan,actions:[{plan_step:0,status:"stale"}],readings:[],now:t0}).type,"review"));
test("finishes once the final title is in place",()=>assert.equal(nextStep({plan,actions:[applied(0,7),applied(FINAL_STEP,14)],readings:[],now:t0+15*DAY}).type,"finish"));
