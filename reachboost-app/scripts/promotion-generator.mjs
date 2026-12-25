// Ground drafts in supplied content metadata, never invent endorsements or results.
export function promotionVariants({title,topic,angle:raw=""}){
 const subject=String(title||topic||"").replace(/\s+/g," ").trim().slice(0,200);
 if(!subject)return [];
 const angle=String(raw||"").trim().slice(0,120)||"this topic";
 return [
 `Exploring ${subject}.\n\nWhat has been your experience with ${angle}?`,
 `A different perspective on ${subject}.\n\nWhich practical questions about ${angle} would you like to see explored next?`,
 `For anyone interested in ${angle}: ${subject}.\n\nWhat would you look for when evaluating this approach?`
 ].map(commentary=>({title:subject,commentary}));
}
export function generatePromotion({title,topic,plan,previous=[]}){
 if(!plan.nextAction)return null;
 const draft=promotionVariants({title,topic,angle:plan.nextAction.angle}).find(v=>!previous.some(p=>p.commentary===v.commentary));
 return draft?{...draft,channel:"LinkedIn",requiresExactApproval:true}:null;
}
