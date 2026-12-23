// A Bloom filter: "is this a word?" in a bit more than one byte per word. It never says no to a word that was put in. It says yes to about
// 1 in 100 that were not, which is the safe side here: those are searches that are left uncorrected.
export const BITS_PER_WORD = 10;
export const HASHES = 7;

/** The bits that stand for a word in a filter of `size` bits. */
export function bitsOf(word: string, size: number): number[] {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < word.length; i++) {
    a = Math.imul(a ^ word.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ word.charCodeAt(i), 0x5bd1e995) >>> 0;
    b ^= b >>> 15;
  }
  a = (a ^ (a >>> 16)) >>> 0;
  b = (b | 1) >>> 0;
  return Array.from({ length: HASHES }, (_, i) => (a + i * b) % size);
}

export function wordFilter(base64: string): (word: string) => boolean {
  const raw = atob(base64);
  const size = raw.length * 8;
  return (word) => bitsOf(word, size).every((bit) => raw.charCodeAt(bit >> 3) & (1 << (bit & 7)));
}
