import { timingSafeEqual } from "node:crypto";
/** Accepts the server token. proxy.ts adds it for a signed-in workspace session. */
export function authorized(request: Request) {
  const secret = process.env.REACHBOOST_ADMIN_TOKEN;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + secret);
  return !!secret && actual.length === expected.length && timingSafeEqual(actual, expected);
}
export const isId = (value: unknown): value is string => typeof value === "string" && /^\d{1,18}$/.test(value);
