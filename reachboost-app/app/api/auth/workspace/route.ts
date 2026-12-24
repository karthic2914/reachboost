import { NextRequest, NextResponse } from "next/server";
import { cookieName, equal, issueSession, validSession } from "../../../lib/workspace-session";
export function GET(request:NextRequest) {
  return NextResponse.json({authenticated:validSession(request.cookies.get(cookieName)?.value)},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(request:NextRequest) {
  if(request.headers.get("sec-fetch-site")!=="same-origin")return NextResponse.json({error:"Forbidden"},{status:403});
  const password=process.env.REACHBOOST_WORKSPACE_PASSWORD;
  if(!password||password.length<24)return NextResponse.json({error:"Workspace sign-in is not configured"},{status:503});
  const body=await request.json().catch(()=>null);
  if(typeof body?.password!=="string"||!equal(body.password,password))return NextResponse.json({error:"Invalid password"},{status:401});
  const response=NextResponse.json({authenticated:true});
  response.cookies.set(cookieName,issueSession(),{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:28800});
  return response;
}
export function DELETE(request:NextRequest) {
  if(request.headers.get("sec-fetch-site")!=="same-origin")return NextResponse.json({error:"Forbidden"},{status:403});
  const response=NextResponse.json({authenticated:false});
  response.cookies.delete(cookieName);
  return response;
}
