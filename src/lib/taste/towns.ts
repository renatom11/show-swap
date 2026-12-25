// Where a player is collected for. Card data never says it, but a room in Michigan is full of people who would cross a hall for
// anybody who played for Detroit. Only well-known players, and only the towns their fans know them by. Keys are norm() of the
// name without "Jr." or "II" (see whoOf in ./traits). A player who is not listed simply has no town: nothing is guessed.
const LIST: Record<string, string> = {
  Detroit:
    "cade cunningham|jalen duren|ausar thompson|jaden ivey|isiah thomas|joe dumars|grant hill|ben wallace|chauncey billups|dennis rodman|bill laimbeer|" +
    "barry sanders|calvin johnson|matthew stafford|jared goff|amon ra st brown|aidan hutchinson|jahmyr gibbs|jameson williams|sam laporta|" +
    "al kaline|ty cobb|alan trammell|lou whitaker|miguel cabrera|justin verlander|tarik skubal|riley greene|spencer torkelson|kerry carpenter|" +
    "steve yzerman|gordie howe|sergei fedorov|nicklas lidstrom|pavel datsyuk|moritz seider|lucas raymond|dylan larkin",
  Chicago:
    "michael jordan|scottie pippen|derrick rose|walter payton|caleb williams|justin fields|mike ditka|brian urlacher|frank thomas|ernie banks|ryne sandberg|kris bryant|" +
    "connor bedard|patrick kane|jonathan toews|stan mikita|bobby hull",
  "Los Angeles":
    "kobe bryant|magic johnson|shaquille oneal|jerry west|lebron james|luka doncic|justin herbert|cooper kupp|sandy koufax|clayton kershaw|mookie betts|shohei ohtani|mike trout|wayne gretzky|anze kopitar",
  Cleveland: "lebron james|kyrie irving|donovan mitchell|evan mobley|jim brown|myles garrett|bernie kosar|jose ramirez|jim thome|bob feller",
  "New York":
    "patrick ewing|jalen brunson|walt frazier|derek jeter|aaron judge|mickey mantle|mariano rivera|babe ruth|lou gehrig|yogi berra|juan soto|joe namath|lawrence taylor|eli manning|malik nabers|mark messier|henrik lundqvist",
  Boston:
    "larry bird|jayson tatum|jaylen brown|bill russell|paul pierce|tom brady|rob gronkowski|drake maye|ted williams|david ortiz|carl yastrzemski|bobby orr|ray bourque|david pastrnak",
  Dallas: "luka doncic|dirk nowitzki|cooper flagg|emmitt smith|troy aikman|michael irvin|deion sanders|roger staubach|dak prescott|ceedee lamb|micah parsons|mike modano",
  Philadelphia: "allen iverson|julius erving|joel embiid|tyrese maxey|jalen hurts|saquon barkley|brian dawkins|reggie white|bryce harper|mike schmidt|bobby clarke|eric lindros",
  "San Francisco": "stephen curry|klay thompson|joe montana|jerry rice|steve young|brock purdy|christian mccaffrey|willie mays|barry bonds|buster posey",
  "Kansas City": "patrick mahomes|travis kelce|george brett|bobby witt",
  Pittsburgh: "terry bradshaw|troy polamalu|ben roethlisberger|tj watt|roberto clemente|paul skenes|mario lemieux|sidney crosby|jaromir jagr|evgeni malkin",
  Milwaukee: "giannis antetokounmpo|kareem abdul jabbar|robin yount|hank aaron|christian yelich|jackson chourio",
  "Green Bay": "aaron rodgers|brett favre|bart starr|jordan love",
  Houston: "hakeem olajuwon|james harden|cj stroud|nolan ryan|craig biggio|jose altuve",
  "San Antonio": "victor wembanyama|tim duncan|david robinson|tony parker|manu ginobili|stephon castle",
  "Oklahoma City": "shai gilgeous alexander|kevin durant|russell westbrook|chet holmgren|jalen williams",
  Minnesota: "anthony edwards|kevin garnett|randy moss|justin jefferson|adrian peterson|kirby puckett|joe mauer|byron buxton|kirill kaprizov",
  Denver: "nikola jokic|john elway|peyton manning|todd helton|nathan mackinnon|cale makar|joe sakic|patrick roy|bo nix",
  Indianapolis: "reggie miller|tyrese haliburton|peyton manning|andrew luck|marvin harrison|anthony richardson",
  Atlanta: "trae young|dominique wilkins|michael vick|julio jones|bijan robinson|hank aaron|chipper jones|ronald acuna|greg maddux",
  Seattle: "ken griffey|ichiro suzuki|julio rodriguez|randy johnson|edgar martinez|gary payton|shawn kemp|russell wilson|steve largent",
  Baltimore: "lamar jackson|ray lewis|ed reed|johnny unitas|cal ripken|gunnar henderson|adley rutschman|jackson holliday",
  Buffalo: "josh allen|jim kelly|thurman thomas|dominik hasek|rasmus dahlin",
  Cincinnati: "joe burrow|jamarr chase|boomer esiason|johnny bench|pete rose|joey votto|elly de la cruz",
  Washington: "jayden daniels|john riggins|alexander ovechkin|bryce harper|james wood",
  Miami: "dwyane wade|dan marino|tua tagovailoa|tyreek hill",
  Orlando: "paolo banchero|franz wagner|shaquille oneal|dwight howard|penny hardaway|anfernee hardaway",
  Memphis: "ja morant|pau gasol|zach edey",
  "New Orleans": "zion williamson|drew brees|alvin kamara|chris paul",
  Charlotte: "lamelo ball|brandon miller|larry johnson|muggsy bogues|cam newton|bryce young",
  Edmonton: "connor mcdavid|wayne gretzky|leon draisaitl|mark messier",
  Toronto: "vince carter|scottie barnes|auston matthews|vladimir guerrero|roy halladay|doug gilmour",
  "St. Louis": "stan musial|ozzie smith|albert pujols|kurt warner|marshall faulk|brett hull",
};

const byPlayer = new Map<string, string[]>();
for (const [town, names] of Object.entries(LIST)) for (const n of names.split("|")) byPlayer.set(n, [...(byPlayer.get(n) ?? []), town]);

export function townsOf(who: string): readonly string[] {
  return byPlayer.get(who) ?? [];
}
/** Every player in the list who has this word as a name, by norm(): for "Clemente", typed by somebody who knows which one (src/lib/data/surname.ts). */
export const playersCalled = (word: string): string[] => [...byPlayer.keys()].filter((who) => who.split(" ").includes(word));
