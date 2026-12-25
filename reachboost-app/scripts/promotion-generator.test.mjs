import test from "node:test";
import assert from "node:assert/strict";
import {promotionVariants} from "./promotion-generator.mjs";
test("a comparison names what is compared",()=>{
 const [first,second,third]=promotionVariants({title:"ChatGPT vs v0 vs Codex — Building & Debugging a Real App",platform:"YouTube"}).map(v=>v.commentary);
 assert.equal(first,"ChatGPT, v0 or Codex?\n\nThis video puts them side by side: Building & Debugging a Real App.\n\nWhich one do you use, and why?");
 assert.equal(new Set([first,second,third]).size,3);
});
test("other titles stay as written, without hashtags",()=>{
 const drafts=promotionVariants({title:"Stylish Login Page #bootstrap #html"}).map(v=>v.commentary);
 assert.ok(drafts.every(d=>d.includes("Stylish Login Page")&&!d.includes("#")));
 assert.deepEqual(promotionVariants({title:"#only"}),[]);
});
