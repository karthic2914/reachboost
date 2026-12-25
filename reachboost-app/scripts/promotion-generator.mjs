// Ground drafts in supplied content metadata, never invent endorsements or results.
const list=(names,word)=>names.slice(0,-1).join(", ")+" "+word+" "+names.at(-1);

export function promotionVariants({title,topic,platform=""}){
 const subject=String(title||topic||"").replace(/#[\p{L}\p{N}_]+/gu,"").replace(/\s+/g," ").trim().slice(0,200);
 if(!subject)return [];
 const [head,...rest]=subject.split(/\s+[—–|-]\s+|:\s+/),about=rest.join(", ").trim(),names=head.split(/\s+vs\.?\s+/i).map(n=>n.trim()).filter(Boolean);
 const it=platform==="YouTube"?"This video":"This resource";
 // For video acquisition, give readers a concrete reason to watch rather than asking for comments on the promotional post.
 if(platform==="YouTube"){
  const comparison=names.length>1&&names.every(n=>n.length<=30);
  const focus=comparison?list(names,"and"):subject;
  const detail=comparison&&about?" — "+about:"";
  const coding=/\b(coding|debugging|development|javascript|app)\b/i.test(subject);
  const hooks=comparison&&coding?[
   `Comparing AI coding tools for your next project? Watch ${focus}${detail}.`,
   `Working with AI-assisted code? See ${focus}${detail} in this video.`,
   `Before choosing an AI coding assistant, watch this comparison: ${focus}${detail}.`
  ]:[`Interested in ${focus}${detail}? Watch the video for a closer look.`,`Exploring ${focus}${detail}? Here is a video on that topic.`,`Looking for a video about ${focus}${detail}? Watch here.`];
  return hooks.map(commentary=>({title:subject,commentary}));
 }
 if(names.length>1&&names.every(n=>n.length<=30)&&/\b(coding|debugging|development|javascript|app)\b/i.test(subject)){
  const tools=list(names,"and");
  return [
   `Choosing an AI coding tool is easy. Knowing when to trust its output is harder.\n\n${it} compares ${tools}${about?" — "+about:""}.\n\nHow do you verify AI-generated code before shipping it?`,
   `For developers comparing ${tools}: ${it.toLowerCase()} explores ${about||subject}.\n\nWhat matters most in your workflow — code quality, debugging, or speed?`,
   `AI-assisted development still needs engineering judgment.\n\n${subject}\n\nWhich tool would you trust to diagnose a bug, and why?`
  ].map(commentary=>({title:subject,commentary}));
 }
 const texts=names.length>1&&names.every(n=>n.length<=30)?[
  `${list(names,"or")}?\n\n${it} covers them all${about?": "+about:""}.\n\nWhich one do you use, and why?`,
  `Trying to keep up with ${list(names,"and")}? ${it} covers them all${about?": "+about:""}.\n\nHas one of them ever let you down?`,
  `${about?about+", with ":""}${list(names,"and")}.\n\nWhat should be covered next?`
 ]:[
  `${subject}\n\nWhat has worked for you?`,
  `If you are working on this too, this may help:\n\n${subject}`,
  `${subject}\n\nWhat would you like to see covered next?`
 ];
 return texts.map(commentary=>({title:subject,commentary}));
}
export function generatePromotion({title,topic,platform="",plan,previous=[]}){
 if(!plan.nextAction)return null;
 const draft=promotionVariants({title,topic,platform}).find(v=>!previous.some(p=>p.commentary===v.commentary));
 return draft?{...draft,channel:"LinkedIn",requiresExactApproval:true}:null;
}
