import "server-only";
import {pool} from "./db";
import {decryptToken} from "./linkedin-crypto";
export async function ownerToken(channelId:string){
 const account=(await pool.query("SELECT encrypted_refresh_token FROM youtube_accounts WHERE channel_id=$1",[channelId])).rows[0];
 if(!account)throw Error("Channel not connected");
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID!,client_secret:process.env.YOUTUBE_CLIENT_SECRET!,refresh_token:decryptToken(account.encrypted_refresh_token),grant_type:"refresh_token"}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Reauthorization required");const t=await r.json();if(typeof t.access_token!=="string")throw Error("Token unavailable");return t.access_token as string;
}
type Snippet={title:string;description:string;tags:string[];categoryId:string;defaultLanguage?:string;defaultAudioLanguage?:string};
/** The fields an update must send back, so nothing the owner set is lost. */
function editable(s:Snippet):Snippet{
 return {title:s.title,description:s.description||"",tags:s.tags||[],categoryId:s.categoryId,...(s.defaultLanguage?{defaultLanguage:s.defaultLanguage}:{}),...(s.defaultAudioLanguage?{defaultAudioLanguage:s.defaultAudioLanguage}:{})};
}
export const sameSnippet=(a:object,b:object)=>{const order=(o:object)=>JSON.stringify(Object.entries(o).sort(([x],[y])=>x.localeCompare(y)));return order(a)===order(b);};
export async function readOwnedVideo(id:string,channelId:string,token:string):Promise<Snippet>{
 const r=await fetch("https://www.googleapis.com/youtube/v3/videos?"+new URLSearchParams({part:"snippet",id}),{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Video unavailable");const item=(await r.json()).items?.[0];if(item?.snippet?.channelId!==channelId)throw Error("Ownership mismatch");
 return editable(item.snippet);
}
export async function updateOwnedVideo(id:string,token:string,snippet:Snippet):Promise<Snippet>{
 const r=await fetch("https://www.googleapis.com/youtube/v3/videos?part=snippet",{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({id,snippet}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Update requires verification");
 // YouTube may tidy the text, so its own version is what later checks compare with.
 const saved=await r.json();return saved?.snippet?.title?editable(saved.snippet):snippet;
}
