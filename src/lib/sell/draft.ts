/** Where a phone keeps the list that somebody pasted under "What you have", until it is saved. */
export const sellDraft = (userId: number, slug: string) => `${userId}:${slug}:sell`;
