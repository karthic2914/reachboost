// Runs everything ReachBoost needs in one process group: database update, web app and background workers.
import {spawn} from "node:child_process";
const port=process.env.PORT||"3000",local="http://127.0.0.1:"+port;
const env={...process.env,PORT:port,REACHBOOST_INTERNAL_URL:local};
const running=new Set();
let stopping=false;
const log=text=>console.log("[reachboost] "+text);
function run(args){const child=spawn(process.execPath,args,{env,stdio:"inherit"});running.add(child);const exited=new Promise(resolve=>child.once("exit",code=>{running.delete(child);resolve(code);}));return {child,exited};}
function stop(code){if(stopping)return;stopping=true;for(const child of running)child.kill("SIGTERM");setTimeout(()=>{for(const child of running)child.kill("SIGKILL");process.exit(code);},8000);Promise.all([...running].map(c=>new Promise(r=>c.once("exit",r)))).then(()=>process.exit(code));}
process.on("SIGTERM",()=>stop(0));process.on("SIGINT",()=>stop(0));
/** A worker that stops is started again, slower each time it fails quickly. */
async function keep(name,script){
 let wait=1000;
 while(!stopping){
  const started=Date.now(),code=await run([script]).exited;
  if(stopping)return;
  wait=Date.now()-started>60000?1000:Math.min(wait*2,60000);
  log(`${name} stopped (${code}). Starting again in ${wait/1000} s.`);
  await new Promise(r=>setTimeout(r,wait));
 }
}
if(await run(["scripts/init-db.mjs"]).exited!==0){log("The database update failed. Check DATABASE_URL.");process.exit(1);}
const web=run(["node_modules/next/dist/bin/next","start","-p",port]);
web.exited.then(()=>{if(!stopping){log("The web app stopped.");stop(1);}});
for(let i=0;i<60&&!stopping;i++){
 if(await fetch(local+"/api/health",{signal:AbortSignal.timeout(3000)}).then(r=>r.ok,()=>false))break;
 await new Promise(r=>setTimeout(r,1000));
}
if(!stopping){
 void keep("Planning worker","scripts/boost-worker.mjs");
 if(process.env.REACHBOOST_PUBLISHING==="on"){log("Publishing is on.");void keep("Publishing worker","scripts/promotion-worker.mjs");}
 else log("Publishing is off. Set REACHBOOST_PUBLISHING=on to send approved posts and video edits.");
}
