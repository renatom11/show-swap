import { take } from "./take";

const w = take("words");
const text = (s: string | undefined) => s ?? "";
export const EN = text(w.EN), FR = text(w.FR), DE = text(w.DE), ES = text(w.ES), IT = text(w.IT);
export const JA = text(w.JA), KO = text(w.KO), ZH_HANS = text(w.ZH_HANS), ZH_HANT = text(w.ZH_HANT);
export const KNOWN = text(w.KNOWN), OTHER = text(w.OTHER);
