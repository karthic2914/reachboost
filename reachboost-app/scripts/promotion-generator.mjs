// Ground drafts in supplied content metadata, never invent endorsements or results.
export function generatePromotion({title,topic,plan,previous=[]}){
 const subject=String(title||topic||"").replace(/\s+/g," ").trim().slice(0,200);
 if(!subject||!plan.nextAction)return null;
 const angle=String(plan.nextAction.angle||"").trim().slice(0,120);
 const variants=[
 `Exploring ${subject}.\n\nWhat has been your experience with ${angle||"this topic"}?`,
 `A different perspective on ${subject}.\n\nWhich practical questions about ${angle||"this topic"} would you like to see explored next?`,
 `For anyone interested in ${angle||"this topic"}: ${subject}.\n\nWhat would you look for when evaluating this approach?`
 ];
 const commentary=variants.find(v=>!previous.some(p=>p.commentary===v));
 return commentary?{title:subject,commentary,channel:"LinkedIn",requiresExactApproval:true}:null;
}
