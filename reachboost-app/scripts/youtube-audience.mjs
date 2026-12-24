import {words} from "./growth-intelligence.mjs";
export async function youtubeAudience({videoId,visibility,keywords,key,fetcher=fetch}){
 const candidates=new Map();
 for(const sample of visibility?.samples||[])for(const item of sample.relatedVideos||[])if(item.id!==videoId&&/^[\w-]{11}$/.test(item.id))candidates.set(item.id,item);
 const ids=[...candidates.keys()].slice(0,15);
 const sources=[];
 async function get(resource,params){try{const url=new URL("https://www.googleapis.com/youtube/v3/"+resource);url.search=new URLSearchParams({...params,key}).toString();const r=await fetcher(url,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const data=await r.json();sources.push({resource,status:"ok"});return data.items||[];}catch{sources.push({resource,status:"unavailable"});return [];}}
 const videos=ids.length?await get("videos",{part:"snippet,statistics",id:ids.join(",")}):[];
 const terms=new Set(keywords.flatMap(k=>words(k.phrase)));
 const competitors=videos.filter(v=>v.snippet?.title).map(v=>({id:v.id,title:v.snippet.title,channelId:v.snippet.channelId,channelTitle:v.snippet.channelTitle,publishedAt:v.snippet.publishedAt,views:v.statistics?.viewCount??null,likes:v.statistics?.likeCount??null,comments:v.statistics?.commentCount??null,matchedTerms:words(v.snippet.title).filter(t=>terms.has(t)),url:"https://www.youtube.com/watch?v="+v.id}));
 const channelIds=[...new Set(competitors.map(v=>v.channelId).filter(Boolean))].slice(0,15);
 const channels=channelIds.length?await get("channels",{part:"snippet,statistics",id:channelIds.join(",")}):[];
 const relatedChannels=channels.map(c=>({id:c.id,title:c.snippet?.title,subscribers:c.statistics?.hiddenSubscriberCount?null:c.statistics?.subscriberCount??null,matchingVideos:competitors.filter(v=>v.channelId===c.id).length,url:"https://www.youtube.com/channel/"+c.id}));
 const questions=[];
 for(const id of [videoId,...ids.slice(0,3)]){
 const comments=await get("commentThreads",{part:"snippet",videoId:id,maxResults:"30",order:"relevance",textFormat:"plainText"});
 for(const row of comments){const value=row.snippet?.topLevelComment?.snippet?.textDisplay;if(typeof value!=="string")continue;for(const part of value.match(/[^.!?\n]{8,240}\?/g)||[]){const matched=[...new Set(words(part).filter(t=>terms.has(t)))];if(matched.length>=1)questions.push({question:part.trim(),videoId:id,matchedTerms:matched,source:"public comment",publicationAuthorized:false});}}
 }
 const unique=[...new Map(questions.map(q=>[q.question.toLowerCase(),q])).values()].sort((a,b)=>b.matchedTerms.length-a.matchedTerms.length).slice(0,30);
 return {checkedAt:new Date().toISOString(),competitors,relatedChannels,questions:unique,sources,status:sources.every(s=>s.status==="ok")?"ready":sources.some(s=>s.status==="ok")?"partial":"unavailable",scope:"Sampled public videos and questions; no individual targeting or automatic comments"};
}
