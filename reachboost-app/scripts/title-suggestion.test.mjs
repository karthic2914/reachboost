import test from "node:test";
import assert from "node:assert/strict";
import {suggestTitle} from "./title-suggestion.mjs";
const title="ChatGPT vs v0 vs Claude vs Copilot vs Codex — Building & Debugging a Real App";
test("tools that work together get a how-to title",()=>{
 assert.equal(suggestTitle({title,description:"See how five AI tools work together to build an app."}).title,"How to Build & Debug a Real App with AI: ChatGPT, v0, Claude, Copilot & Codex");
});
test("a real comparison and unclear titles are left alone",()=>{
 assert.equal(suggestTitle({title,description:"Which one wins?"}),null);
 assert.equal(suggestTitle({title:"Login page",description:"They work together"}),null);
 assert.equal(suggestTitle({title:"A vs B — The truth",description:"They work together"}),null);
 assert.equal(suggestTitle(),null);
});
