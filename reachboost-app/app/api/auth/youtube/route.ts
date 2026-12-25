import {NextRequest,NextResponse} from "next/server";
import {randomBytes} from "node:crypto";
import {cookieName,issueSession,validSession} from "../../../lib/workspace-session";
export async function POST(request:NextRequest){
 if(!validSession(request.cookies.get(cookieName)?.value)||request.headers.get("sec-fetch-site")!=="same-origin")return NextResponse.json({error:"Unauthorized"},{status:401});
 const clientId=process.env.YOUTUBE_CLIENT_ID,redirect=process.env.YOUTUBE_REDIRECT_URI;
 if(!clientId||!redirect||!process.env.YOUTUBE_CLIENT_SECRET)return NextResponse.json({error:"YouTube OAuth configuration missing"},{status:503});
 const state=randomBytes(32).toString("hex");
 const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:"code",scope:"https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/yt-analytics.readonly",access_type:"offline",prompt:"consent",state}).toString();
 const response=NextResponse.json({authorizationUrl:url.href});
 // The strict session cookie is not sent when Google redirects back, so this short-lived cookie carries proof of sign-in.
 response.cookies.set("rb_youtube_state",state+":"+issueSession(),{httpOnly:true,secure:true,sameSite:"lax",maxAge:600,path:"/api/auth/youtube"});
 return response;
}
