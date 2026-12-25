// Ground drafts in supplied content metadata, never invent endorsements or results.
const list=(names,word)=>names.slice(0,-1).join(", ")+" "+word+" "+names.at(-1);

export function promotionVariants({title,topic,platform=""}){
 const subject=String(title||topic||"").replace(/#[\p{L}\p{N}_]+/gu,"").replace(/\s+/g," ").trim().slice(0,200);
 if(!subject)return [];
 const [head,...rest]=subject.split(/\s+[—–|-]\s+|:\s+/),about=rest.join(", ").trim(),names=head.split(/\s+vs\.?\s+/i).map(n=>n.trim()).filter(Boolean);
 const it=platform==="YouTube"?"This video":"This";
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
export function generatePromotion({title,topic,plan,previous=[]}){
 if(!plan.nextAction)return null;
 const draft=promotionVariants({title,topic}).find(v=>!previous.some(p=>p.commentary===v.commentary));
 return draft?{...draft,channel:"LinkedIn",requiresExactApproval:true}:null;
}
