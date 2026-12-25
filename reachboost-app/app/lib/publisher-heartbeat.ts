/** The publishing worker calls in every 30 seconds, which shows that publishing is on. */
const store = globalThis as unknown as { reachboostPublisherSeen?: number };
export const markPublisher = () => { store.reachboostPublisherSeen = Date.now(); };
export const publisherSeen = () => store.reachboostPublisherSeen ?? 0;
