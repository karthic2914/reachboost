import { NextRequest, NextResponse } from "next/server";
import { cookieName, validSession } from "./app/lib/workspace-session";
export function proxy(request:NextRequest) {
  if(!validSession(request.cookies.get(cookieName)?.value))return NextResponse.next();
  if(!["GET","HEAD","OPTIONS"].includes(request.method)&&request.headers.get("sec-fetch-site")!=="same-origin")return NextResponse.json({error:"Forbidden"},{status:403});
  const headers=new Headers(request.headers);
  headers.set("authorization","Bearer "+process.env.REACHBOOST_ADMIN_TOKEN);
  return NextResponse.next({request:{headers}});
}
export const config={matcher:["/api/campaigns/:path*","/api/boost/:path*","/api/auth/linkedin","/api/auth/linkedin/status","/api/distribution","/api/acquisition","/api/channels","/api/promotions","/api/youtube/optimization","/api/readiness"]};
