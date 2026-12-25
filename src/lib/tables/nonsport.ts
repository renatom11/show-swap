// Series that are neither a sport nor a game, by the name that stands on the line: "1962 Mars Attacks 36". Only names nobody uses for
// something else. "Star Wars" is one as long as it is not the game.
const SERIES = /\b(?:mars attacks|wacky packages|garbage pail kids|gpk|star trek|civil war news|dinosaurs attack|desert storm|planet of the apes|charlies angels|three stooges|green hornet|twilight zone|addams family|the munsters|munsters|outer limits|lost in space|battlestar galactica|odd rods|ugly stickers|horrors of war|fright flicks|monster laffs?|creature feature|spook stories|the beatles|beatles (?:color|black and white|diary|series)|the monkees|partridge family|yo mtv raps|elvis presley|davy crockett|hopalong cassidy|batman (?:black bat|a series|red bat)|james bond|jurassic park|ghostbusters|twin peaks|saturday night live|bay city rollers|kiss (?:donruss|rock)|donruss kiss|x files|american pie|heritage non sport|non sports?)\b/;
const STAR_WARS = /\bstar wars\b/, GAME = /\b(?:unlimited|destiny|swu|ccg|tcg|decipher|spark of rebellion|shadows of the galaxy|twilight of the republic|jump to lightspeed|legends of the force|secrets of power)\b/;
export function isNonSport(line: string): boolean {
  const t = line.normalize("NFKD").replace(/[\p{M}'’‘]/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
  return SERIES.test(t) || (STAR_WARS.test(t) && !GAME.test(t));
}
