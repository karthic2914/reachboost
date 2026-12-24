import { createHmac, timingSafeEqual } from "node:crypto";
export const cookieName = "rb_workspace";
function signature(value: string) {
  const key = process.env.REACHBOOST_ADMIN_TOKEN;
  if (!key || key.length < 32) throw Error("Workspace configuration unavailable");
  return createHmac("sha256", key).update("workspace-session:"+value).digest("hex");
}
export function equal(a:string,b:string) {
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
}
export function issueSession() {
  const expiry=String(Date.now()+8*60*60*1000);
  return expiry+"."+signature(expiry);
}
export function validSession(value:string|undefined) {
  try {
    const [expiry,mac,...rest]=(value||"").split(".");
    return !rest.length && /^\d{13}$/.test(expiry) && Number(expiry)>Date.now() && equal(mac||"",signature(expiry));
  } catch { return false; }
}
