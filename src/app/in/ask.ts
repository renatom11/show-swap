import { ourAnswer } from "@/components/answer";

/** One question to ./go. `lost`: there was no answer of ours, so nothing is known. */
export async function askGo<T extends object>(body: object, ...keys: (keyof T & string)[]): Promise<(Partial<T> & { error?: string }) | { lost: true; error?: undefined }> {
  try {
    const res = await fetch("/in/go", { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await ourAnswer<T>(res, ...keys)) ?? { lost: true };
  } catch { return { lost: true }; }
}
export const NO_SIGNAL = "No answer from ShowSwap. Check your signal and try again.";
/** Everything we say ends with a full stop. */
export const full = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);
