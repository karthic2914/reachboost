// Suggests a title from what the video says about itself. Returns null when there is nothing certain to improve.
const BASE={building:"Build",debugging:"Debug",creating:"Create",making:"Make",testing:"Test",designing:"Design",deploying:"Deploy",fixing:"Fix",writing:"Write",using:"Use",learning:"Learn",setting:"Set",automating:"Automate",developing:"Develop",coding:"Code"};

/**
 * @param {{title?:string,description?:string,tags?:string[]}} [snippet]
 * "ChatGPT vs v0" promises a contest. When the description says the tools are used together, a how-to title is the honest one.
 */
export function suggestTitle({title="",description="",tags=[]}={}){
 const [head,...rest]=title.trim().split(/\s+[—–|-]\s+|:\s+/),names=head.split(/\s+vs\.?\s+/i).map(n=>n.trim()).filter(Boolean),about=rest.join(" ").trim();
 if(names.length<2||!about||!/\b(work(s|ing)?|used?|using|combined?)\s+(\w+\s+)?together\b/i.test(description))return null;
 const action=about.replace(/^(\w+ing)(\s*(?:&|and|,)\s*)?(\w+ing)?/i,(whole,a,joiner="",b="")=>{
  const first=BASE[a.toLowerCase()],second=b&&BASE[b.toLowerCase()];
  return !first||(b&&!second)?whole:first+joiner+(second||"");
 });
 if(action===about)return null;
 const ai=/\bAI\b/i.test([title,description,...tags].join(" "))&&!/\bAI\b/i.test(action)?" with AI: ":" with ";
 const suggestion=`How to ${action}${ai}${names.slice(0,-1).join(", ")} & ${names.at(-1)}`;
 return suggestion.length<=100?{title:suggestion,reason:"Your title sounds like a contest, but your description says the tools work together. A how-to title matches the video and what learners search for."}:null;
}
