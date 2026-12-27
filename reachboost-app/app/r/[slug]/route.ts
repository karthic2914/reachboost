import { followReferral } from "../../lib/referral";
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return /^[a-f0-9]{12}$/.test(slug) ? followReferral(request, "slug", slug) : new Response("Invalid link", { status: 400 });
}


export const HEAD = GET;
