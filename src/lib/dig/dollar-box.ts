// May "dollar box" be said as what a box is called? The owner decides. Until then each place answers as it always did, and this is the one switch: every
// check for a price asks here (saysMoney and namesPrice in src/lib/sell/kinds.ts, saysPrice in ./boxes.ts). A sum, as in "$1 box" or "5 dollar box", is no name.
const NAME = /(?<![\d$][\s-]?)(?<!\b(?:one|two|three|four|five|ten)[\s-])\b(?:dollar|quarter|dime|nickel|penny)[\s-]+(?:box(?:es)?|bins?)\b/gi;
/** `boxes`: on the dividers and in the name of a box. `lines`: in everything else that strangers read, such as the table's line, the kids' line and a profile. */
const MAY = { boxes: false, lines: true };
export const boxNameRefused = (text: string, where: keyof typeof MAY): boolean => !MAY[where] && text.search(NAME) >= 0;
/** For the words of a box: the name is no price where it may be said. */
export const pastBoxName = (text: string): string => (MAY.boxes ? text.replace(NAME, "box") : text);
