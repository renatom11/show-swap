// "Ask about corners, creases, centering and back": the question about a raw card, in the words of whoever asks. Pure.
export const conditionAsk = (name: string): string => `How are the corners, creases, centering and back of this ${name}?`;
/** Somebody asks what shape a card is in, with our words or their own. */
export const asksCondition = (body: string): boolean => /\b(corners?|creas(e|es|ing)|cent(er|re)(ed|ing)|condition|whitening|surface)\b/i.test(body);
/** The question in the field, under what they had begun to write there. */
export const withQuestion = (draft: string, question = ""): string => (question && !draft.includes(question) ? [draft.trimEnd(), question].filter(Boolean).join("\n") : draft);
/** "I'll be late", for a card that is kept for them. */
export const lateAsk = (name: string, copies = 1): string => `I am running late for ${copies > 1 ? `the ${copies} ` : ""}${name}. Can you still keep ${copies > 1 ? "them" : "it"}?`;
