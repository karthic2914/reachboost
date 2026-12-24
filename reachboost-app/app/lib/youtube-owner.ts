import "server-only";
import {pool} from "./db";
import {decryptToken} from "./linkedin-crypto";
export async function ownerToken(channelId:string){
 const account=(await pool.query("SELECT encrypted_refresh_token FROM youtube_accounts WHERE channel_id=$1",[channelId])).rows[0];
 if(!account)throw Error("Channel not connected");
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID!,client_secret:process.env.YOUTUBE_CLIENT_SECRET!,refresh_token:decryptToken(account.encrypted_refresh_token),grant_type:"refresh_token"}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Reauthorization required");const t=await r.json();if(typeof t.access_token!=="string")throw Error("Token unavailable");return t.access_token as string;
}
export async function readOwnedVideo(id:string,channelId:string,token:string){
 const r=await fetch("https://www.googleapis.com/youtube/v3/videos?"+new URLSearchParams({part:"snippet",id}),{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Video unavailable");const item=(await r.json()).items?.[0];if(item?.snippet?.channelId!==channelId)throw Error("Ownership mismatch");
 const s=item.snippet;return {title:s.title as string,description:(s.description||"") as string,tags:(s.tags||[]) as string[],categoryId:s.categoryId as string,...(s.defaultLanguage?{defaultLanguage:s.defaultLanguage}:{}),...(s.defaultAudioLanguage?{defaultAudioLanguage:s.defaultAudioLanguage}:{})};
}
export async function updateOwnedVideo(id:string,token:string,snippet:Awaited<ReturnType<typeof readOwnedVideo>>){
 const r=await fetch("https://www.googleapis.com/youtube/v3/videos?part=snippet",{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({id,snippet}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Update requires verification");
}
