// "Ask about corners, creases, centering and back": the question about a raw card, in the words of whoever asks. Pure.
export const conditionAsk = (name: string): string => `How are the corners, creases, centering and back of this ${name}?`;
/** Somebody asks what shape a card is in, with our words or their own. */
export const asksCondition = (body: string): boolean => /\b(corners?|creas(e|es|ing)|cent(er|re)(ed|ing)|condition|whitening|surface)\b/i.test(body);
