import {suggestTitle} from "./title-suggestion.mjs";
// Checks one video's own text and numbers, and says what to improve for views, likes and subscribers.
// "auto" items are included in `improved`, the exact text the owner can approve. The rest need the owner.
const QUESTION="What would you like to see next? Tell me in the comments.";
const MAX_BYTES=5000,MAX_TAGS=450;
const clean=text=>text.replace(/#[\p{L}\p{N}_]+/gu," ").replace(/\s+/g," ").trim();
const bytes=text=>new TextEncoder().encode(text).length;

/**
 * @param {{title:string,description:string,tags:string[]}} snippet
 * @param {{channelId?:string,searchTerms?:string[],averagePercent?:number|null,comments?:number|null}} [facts]
 */
export function videoSuggestions(snippet,{channelId="",searchTerms=[],averagePercent=null,comments=null}={}){
 const items=[],improved={title:snippet.title,description:snippet.description,tags:[...snippet.tags]};
 const add=(goal,text,auto=false)=>items.push({goal,text,auto});
 const append=line=>{const next=(improved.description.trimEnd()+"\n\n"+line).trimStart();if(bytes(next)>MAX_BYTES)return false;improved.description=next;return true;};

 const better=suggestTitle(snippet),plain=clean(snippet.title);
 if(better){improved.title=better.title;add("views",better.reason,true);}
 else if(plain&&plain!==snippet.title.trim()&&!/#shorts\b/i.test(snippet.title)){improved.title=plain;add("views","Hashtags take up space in your title. They work just as well in the description.",true);
  const hashtags=[...new Set(snippet.title.match(/#[\p{L}\p{N}_]+/gu)||[])].filter(h=>!snippet.description.includes(h));
  if(hashtags.length)append(hashtags.join(" "));}
 if([...improved.title].length>90)add("views","The title is long, so phones cut off the end. Keep the most important words first.");

 const wanted=[...new Set(searchTerms.map(t=>t.trim().toLowerCase()).filter(Boolean))],known=new Set(improved.tags.map(t=>t.toLowerCase()));
 const extra=[];
 for(const term of wanted){if(!known.has(term)&&!/[<>,]/.test(term)&&[...improved.tags,...extra,term].join(",").length<=MAX_TAGS){extra.push(term);known.add(term);}}
 if(extra.length){improved.tags.push(...extra);add("views","People found this video by searching for "+extra.map(t=>`“${t}”`).join(", ")+". Adding this to your tags can help a little.",true);}
 if(snippet.description.trim().length<150)add("views","The description is very short. Write two or three sentences about what people will learn.");
 if(averagePercent!=null&&averagePercent<35)add("views",`Viewers watch ${averagePercent}% on average. Show the result in the first 15 seconds of your next video.`);

 if(!/#shorts\b/i.test(snippet.title+snippet.description))add("views","Cut a 30 to 45 second Short from the best moment, and set this video as its related video.");

 if(!snippet.description.includes("?")){if(append(QUESTION))add("likes","Ask viewers a question, so they have a reason to comment.",true);}
 if(comments===0)add("likes","Write the first comment yourself and pin it. Ask something easy to answer.");

 if(/^UC[\w-]{22}$/.test(channelId)&&!/sub_confirmation=1/.test(snippet.description)){if(append("Subscribe for more: https://www.youtube.com/channel/"+channelId+"?sub_confirmation=1"))add("subscribers","Add a direct subscribe link to the description.",true);}
 add("subscribers","Link to your next video on the same topic in the end screen, so viewers have a reason to stay.");
 return {items,improved};
}
