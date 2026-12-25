// Compares versions of a video's title by views gained over equal periods. Titles run one after another,
// so this shows timing, not proof. That is why a new title must clearly win to be kept.
const DAY=86400000,MAX_GAP=2*DAY,MIN_VIEWS=30,CLEAR=2;
export const FINAL_STEP=99;

/** Views at a moment, estimated between the two nearest readings. Null when the worker was off too long to say. */
export function viewsAt(readings,time){
 const rows=readings.filter(r=>r.views!=null).map(r=>({t:Date.parse(r.recorded_at),v:Number(r.views)})).filter(r=>Number.isFinite(r.t)).sort((a,b)=>a.t-b.t);
 const after=rows.find(r=>r.t>=time),before=rows.filter(r=>r.t<=time).at(-1);
 if(!before||!after)return null;
 if(after.t===before.t)return before.v;
 return after.t-before.t>MAX_GAP?null:before.v+(after.v-before.v)*(time-before.t)/(after.t-before.t);
}
export function gained(readings,start,days){
 const a=viewsAt(readings,start),b=viewsAt(readings,start+days*DAY);
 return a===null||b===null?null:Math.max(0,Math.round(b-a));
}
/** View counts vary by chance, so a difference counts only when it is well beyond that. */
export function compare(original,variant){
 if(original===null||variant===null)return "unknown";
 if(original+variant<MIN_VIEWS)return "too_few_views";
 const z=(variant-original)/Math.sqrt(original+variant);
 return z>=CLEAR?"better":z<=-CLEAR?"worse":"no_clear_difference";
}

/** Decides the next step of a title test from saved evidence only. */
export function nextStep({plan,actions,readings,promotedAt=[],now=Date.now()}){
 const length=plan.days*DAY;
 const last=actions.at(-1);
 if(last&&["approved","processing","uncertain"].includes(last.status))return {type:"wait",reason:"applying"};
 if(last&&last.status!=="applied")return {type:"review",reason:last.last_error||"The video was edited somewhere else."};
 if(last?.plan_step===FINAL_STEP)return {type:"finish"};
 if(!last){
  const oldest=Math.min(...readings.map(r=>Date.parse(r.recorded_at)));
  const from=Math.max(Number.isFinite(oldest)?oldest:now,0)+length;
  return now>=from&&viewsAt(readings,now-length)!==null?{type:"apply",step:0}:{type:"wait",reason:"baseline",until:new Date(Math.max(from,now)).toISOString()};
 }
 const until=Date.parse(last.applied_at)+length;
 if(now<until)return {type:"wait",reason:"measuring",step:last.plan_step,until:new Date(until).toISOString()};
 if(last.plan_step+1<plan.variants.length)return {type:"apply",step:last.plan_step+1};
 // A reading from after the period is needed before judging it. After two days without one, judge without it.
 if(viewsAt(readings,until)===null&&now<until+MAX_GAP)return {type:"wait",reason:"last_reading"};
 return {type:"decide",result:judge({plan,actions,readings,promotedAt})};
}
export function judge({plan,actions,readings,promotedAt=[]}){
 const applied=actions.filter(a=>a.status==="applied"&&a.plan_step!=null&&a.plan_step!==FINAL_STEP);
 const promoted=start=>promotedAt.some(p=>{const t=Date.parse(p);return t>=start&&t<start+plan.days*DAY;});
 const start=Date.parse(applied[0].applied_at)-plan.days*DAY;
 const original={step:null,title:plan.original_snippet.title,views:gained(readings,start,plan.days),promoted:promoted(start)};
 const variants=applied.map(a=>{const from=Date.parse(a.applied_at);const v={step:a.plan_step,title:plan.variants[a.plan_step].title,views:gained(readings,from,plan.days),promoted:promoted(from)};return {...v,verdict:v.promoted||original.promoted?"mixed_with_promotion":compare(original.views,v.views)};});
 const winner=variants.filter(v=>v.verdict==="better").sort((a,b)=>b.views-a.views)[0]||null;
 return {days:plan.days,original,variants,winner:winner?winner.step:null,causalAttribution:false};
}
