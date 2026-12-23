/** With more than this still out, the vendor is in the middle of packing up, not looking for the last ones. */
export const FEW_OUT = 5;
export interface OutSlab { card_id: number; name: string; grader: string; grade: string; condition: string; cert: boolean; promised: string[] }

/** The slabs to look for now: only once the first card is back in the box, and only when a few are left. */
export const stillOut = <T extends OutSlab>(anyBack: boolean, left: T[]): T[] => (anyBack && left.length <= FEW_OUT ? left : []);
