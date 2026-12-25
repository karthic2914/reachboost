import { followReferral } from "../../lib/referral";
/** Links in posts published before short links existed. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  return /^\d{1,18}$/.test(id) ? followReferral(request, "id", id) : new Response("Invalid link", { status: 400 });
}
