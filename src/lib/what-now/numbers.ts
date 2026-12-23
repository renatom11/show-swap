const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "three", for "a three-way trade". Digits from eleven on. */
export const cardinal = (n: number): string => WORDS[n] ?? String(n);
