/** The platform certainly did not publish, so trying again cannot create a duplicate. */
export class NotPublishedError extends Error {}
/** 4xx answers mean the request was refused. Anything else leaves the outcome unknown. */
export function refuse(service: string, status: number): Error {
  if (status === 401 || status === 403) return new NotPublishedError(service + " refused access. Reconnect the account.");
  if (status === 429) return new NotPublishedError(service + " rate limit reached. Try again later.");
  if (status >= 400 && status < 500) return new NotPublishedError(service + " rejected the post (" + status + ").");
  return new Error(service + " did not confirm the post (" + status + ").");
}
