// The sports cards of the demo floor. There is no free source for them, so this list is written by hand: real players in real products,
// a rookie only in the products of the rookie year, and a card number only where it is certain. The figures are made up to be plausible
// (dollars for an ungraded copy in the usual condition) and are shown as what they are in the app: a value from a collection file.

export interface Item {
  game: string; set: string; year: number; name: string; number: string; variant: string; dollars: number; tags: string; modern: boolean;
}
type Parallel = [name: string, times: number];
const split = (s: string) => s.split(",").map((x) => { const [name, v, number = ""] = x.trim().split(":"); return { name, v: Number(v), number }; });
/** One item per player and variant. `parallels`: [name, times the plain card]. */
function product(game: string, year: number, set: string, players: string, parallels: Parallel[], times = 1, tags = ""): Item[] {
  return split(players).flatMap((p) => parallels.map(([variant, m]) => ({
    game, set, year, name: p.name, number: p.number, variant, dollars: Math.max(0.25, p.v * m * times), tags: `${tags} ${set} ${p.name}`.toLowerCase(), modern: year >= 1996,
  })));
}
const PRIZM: Parallel[] = [["", 1], ["Silver", 4.5], ["Green", 2], ["Red White and Blue", 2]];
const PLAIN: Parallel[] = [["", 1]];

const NBA_ROOKIES = {
  2018: "Luka Doncic:55,Trae Young:6,Shai Gilgeous-Alexander:60,Jaren Jackson Jr.:4,Deandre Ayton:2,Michael Porter Jr.:3,Mikal Bridges:4,Jalen Brunson:22,Collin Sexton:2,Miles Bridges:2,Donte DiVincenzo:2",
  2019: "Zion Williamson:9,Ja Morant:11,RJ Barrett:3,Darius Garland:4,Tyler Herro:4,Coby White:3,De'Andre Hunter:2,Jordan Poole:3,Rui Hachimura:2,Sekou Doumbouya:1",
  2020: "Anthony Edwards:24,LaMelo Ball:8,Tyrese Haliburton:9,Tyrese Maxey:12,James Wiseman:1,Killian Hayes:1,Isaiah Stewart:2,Saddiq Bey:1,Immanuel Quickley:2,Desmond Bane:3,Deni Avdija:4",
  2021: "Jalen Green:4,Evan Mobley:7,Scottie Barnes:5,Franz Wagner:6,Josh Giddey:4,Jalen Suggs:2,Alperen Sengun:8,Cam Thomas:2,Jonathan Kuminga:2,Trey Murphy III:3",
  2022: "Paolo Banchero:8,Chet Holmgren:8,Jabari Smith Jr.:3,Jaden Ivey:3,Jalen Duren:5,Jalen Williams:9,Bennedict Mathurin:3,Keegan Murray:2,Shaedon Sharpe:3,Walker Kessler:2",
  2023: "Victor Wembanyama:42,Brandon Miller:5,Scoot Henderson:3,Ausar Thompson:5,Amen Thompson:9,Keyonte George:3,Jaime Jaquez Jr.:2,Brandin Podziemski:2,Cason Wallace:2,Dereck Lively II:3,Marcus Sasser:1",
  2024: "Zaccharie Risacher:4,Alex Sarr:4,Reed Sheppard:4,Stephon Castle:7,Ron Holland II:3,Dalton Knecht:2,Zach Edey:3,Matas Buzelis:4,Donovan Clingan:2,Rob Dillingham:2,Jared McCain:4",
};
const NBA_STARS = "LeBron James:4,Stephen Curry:4,Kevin Durant:2.5,Giannis Antetokounmpo:3,Nikola Jokic:3,Joel Embiid:1,Kawhi Leonard:1.5,James Harden:1.5,Damian Lillard:1.5,Jayson Tatum:2.5,Devin Booker:2,Donovan Mitchell:1.5,Kyrie Irving:1.5";
const NBA_OLD = [
  ...product("Basketball", 1986, "Fleer", "Charles Barkley:140:7,Patrick Ewing:70:32,Karl Malone:60:68,Hakeem Olajuwon:110:82,Isiah Thomas:45:109,Dominique Wilkins:70:121,Clyde Drexler:55:26,Chris Mullin:20:77,James Worthy:25:131,Magic Johnson:35:53,Larry Bird:40:9,Kareem Abdul-Jabbar:20:1,Julius Erving:18:31,Joe Dumars:18:27,Kevin McHale:9:73", PLAIN, 1, "old"),
  ...product("Basketball", 1989, "Hoops", "David Robinson:3:138,Magic Johnson:1,Larry Bird:1,Isiah Thomas:1,Joe Dumars:1,Dennis Rodman:2", PLAIN, 1, "old"),
  ...product("Basketball", 1990, "Fleer", "Michael Jordan:8:26,Magic Johnson:1,Larry Bird:1,Dennis Rodman:1,Joe Dumars:.5", PLAIN, 1, "old"),
  ...product("Basketball", 1990, "SkyBox", "Michael Jordan:7:41,Magic Johnson:1,Isiah Thomas:.75,Charles Barkley:.75", PLAIN, 1, "old"),
  ...product("Basketball", 1991, "Upper Deck", "Michael Jordan:6:44,Magic Johnson:1,Larry Bird:1,Scottie Pippen:1,Isiah Thomas:.5", PLAIN, 1, "old"),
  ...product("Basketball", 1992, "Upper Deck", "Shaquille O'Neal:9:1,Michael Jordan:5:23,Scottie Pippen:1", PLAIN, 1, "old"),
  ...product("Basketball", 1992, "Topps", "Shaquille O'Neal:5:362", PLAIN, 1, "old"),
  ...product("Basketball", 1996, "Topps", "Kobe Bryant:55:138,Allen Iverson:14:171", PLAIN, 1, "old"),
  ...product("Basketball", 1996, "Topps Chrome", "Allen Iverson:160:171,Ray Allen:35:217,Steve Nash:40:182", PLAIN, 1, "old"),
  ...product("Basketball", 2003, "Topps", "LeBron James:180:221,Dwyane Wade:22:225,Carmelo Anthony:14:223,Chris Bosh:6:224,Darko Milicic:1:222", PLAIN, 1, "old"),
];
export const BASKETBALL = [
  ...Object.entries(NBA_ROOKIES).flatMap(([y, who]) => [
    ...product("Basketball", +y, "Prizm", who, PRIZM, 1, "rookie"),
    ...product("Basketball", +y, "Donruss Optic", who, [["Rated Rookie", 1], ["Holo Rated Rookie", 4]], 0.8, "rookie"),
    ...product("Basketball", +y, "Select", who, [["Concourse", 1], ["Concourse Silver", 2.5]], 0.7, "rookie"),
    ...product("Basketball", +y, "NBA Hoops", who, PLAIN, 0.3, "rookie"),
    ...product("Basketball", +y, "Donruss", who, [["Rated Rookie", 1]], 0.35, "rookie"),
    ...(+y >= 2019 ? product("Basketball", +y, "Mosaic", who, [["", 1], ["Silver", 3]], 0.4, "rookie") : []),
    ...product("Basketball", +y, "Prizm", NBA_STARS, PRIZM, 0.8, "star"),
    ...product("Basketball", +y, "Donruss Optic", NBA_STARS, [["", 1], ["Holo", 4]], 0.6, "star"),
  ]),
  ...product("Basketball", 2025, "Topps Chrome", "Cooper Flagg:32,Dylan Harper:9,VJ Edgecombe:10,Kon Knueppel:14,Ace Bailey:7,Tre Johnson:4", [["", 1], ["Refractor", 2.5]], 1, "rookie"),
  ...product("Basketball", 2025, "Topps", "Cooper Flagg:15,Dylan Harper:4,VJ Edgecombe:5,Kon Knueppel:6,Ace Bailey:3,Tre Johnson:2", PLAIN, 1, "rookie"),
  ...NBA_OLD,
];

const WNBA_STARS = "Breanna Stewart:4,A'ja Wilson:7,Sabrina Ionescu:6,Diana Taurasi:4,Arike Ogunbowale:2,Kelsey Plum:3,Jewell Loyd:2,Napheesa Collier:3,Jonquel Jones:2";
export const WNBA = [
  ...[2020, 2022, 2023, 2024].flatMap((y) => product("Basketball", y, "Prizm WNBA", WNBA_STARS, [["", 1], ["Silver", 3]])),
  ...product("Basketball", 2022, "Prizm WNBA", "Rhyne Howard:5,NaLyssa Smith:2,Shakira Austin:2", [["", 1], ["Silver", 3]]),
  ...product("Basketball", 2023, "Prizm WNBA", "Aliyah Boston:9,Diamond Miller:2,Jordan Horston:2", [["", 1], ["Silver", 3]]),
  ...product("Basketball", 2024, "Prizm WNBA", "Caitlin Clark:70,Angel Reese:22,Cameron Brink:9,Kamilla Cardoso:5,Rickea Jackson:4,Aaliyah Edwards:3", [["", 1], ["Silver", 3]]),
];

const NFL_ROOKIES = {
  2017: "Patrick Mahomes II:95,Christian McCaffrey:10,George Kittle:8,Cooper Kupp:5,Alvin Kamara:4,T.J. Watt:7,Kenny Golladay:1",
  2018: "Josh Allen:45,Lamar Jackson:32,Saquon Barkley:12,Baker Mayfield:5,Nick Chubb:4,Sam Darnold:4,Kerryon Johnson:1",
  2019: "Kyler Murray:4,DK Metcalf:4,A.J. Brown:6,Deebo Samuel:3,Nick Bosa:5,Josh Jacobs:4,Terry McLaurin:3,T.J. Hockenson:2,Daniel Jones:3",
  2020: "Joe Burrow:28,Justin Herbert:14,Jalen Hurts:18,Tua Tagovailoa:4,Justin Jefferson:22,CeeDee Lamb:9,Jordan Love:9,Jonathan Taylor:7,Tee Higgins:3,D'Andre Swift:3,Jeff Okudah:1",
  2021: "Trevor Lawrence:7,Justin Fields:4,Ja'Marr Chase:15,Jaylen Waddle:3,DeVonta Smith:4,Kyle Pitts:2,Najee Harris:2,Micah Parsons:8,Amon-Ra St. Brown:16,Penei Sewell:5",
  2022: "Kenny Pickett:1,Garrett Wilson:4,Drake London:4,Chris Olave:3,Breece Hall:4,Kenneth Walker III:3,Jameson Williams:5,Aidan Hutchinson:7,Sauce Gardner:3,George Pickens:3",
  2023: "C.J. Stroud:11,Bryce Young:4,Anthony Richardson:2,Will Levis:1,Bijan Robinson:9,Jahmyr Gibbs:15,Sam LaPorta:6,Jack Campbell:3,Brian Branch:3,Puka Nacua:9,Zay Flowers:3,Jaxon Smith-Njigba:6,Jordan Addison:2",
  2024: "Caleb Williams:12,Jayden Daniels:16,Drake Maye:17,Bo Nix:8,J.J. McCarthy:5,Michael Penix Jr.:5,Malik Nabers:7,Marvin Harrison Jr.:5,Brock Bowers:8,Rome Odunze:4,Brian Thomas Jr.:4,Terrion Arnold:3",
};
const NFL_STARS = "Travis Kelce:2,Derrick Henry:2,Tyreek Hill:1,Aaron Rodgers:1.5,Matthew Stafford:1.5,Davante Adams:1";
const LIONS = /golladay|kerryon|hockenson|swift|okudah|st\. brown|sewell|jameson|hutchinson|gibbs|laporta|jack campbell|branch|arnold|barry sanders|billy sims|barney|calvin johnson|stafford|goff|herman moore|spielman|layne|karras/i;
const tagLions = (c: Item): Item => (LIONS.test(c.name) ? { ...c, tags: `${c.tags} lions` } : c);
export const FOOTBALL = [
  ...Object.entries(NFL_ROOKIES).flatMap(([y, who]) => [
    ...product("Football", +y, "Prizm", who, PRIZM, 1, "rookie"),
    ...product("Football", +y, "Donruss Optic", who, [["Rated Rookie", 1], ["Holo Rated Rookie", 4]], 0.8, "rookie"),
    ...product("Football", +y, "Select", who, [["Concourse", 1], ["Concourse Silver", 2.5]], 0.7, "rookie"),
    ...product("Football", +y, "Donruss", who, [["Rated Rookie", 1]], 0.4, "rookie"),
    ...(+y >= 2020 ? product("Football", +y, "Mosaic", who, [["", 1], ["Silver", 3]], 0.4, "rookie") : []),
    ...product("Football", +y, "Prizm", NFL_STARS, PRIZM, 0.8, "star"),
  ]),
  ...[2021, 2022, 2023, 2024].flatMap((y) => product("Football", y, "Prizm", "Jared Goff:1.5", PRIZM, 1, "star")),
  ...product("Football", 2025, "Prizm", "Cam Ward:6,Ashton Jeanty:8,Travis Hunter:7,Jaxson Dart:9,Tetairoa McMillan:5,Emeka Egbuka:6,TreVeyon Henderson:4,Isaac TeSlaa:3", PRIZM, 1, "rookie"),
  ...product("Football", 2009, "Topps Chrome", "Matthew Stafford:40", [["Rookie", 1]], 1, "rookie"),
  ...product("Football", 1999, "Topps", "Barry Sanders:1.5,Dan Marino:1.5,Brett Favre:1,Jerry Rice:1", PLAIN),
].map(tagLions);

export const FOOTBALL_OLD = [
  ["1968 Topps", "Dick Butkus:35:127,Alex Karras:9,Bart Starr:12:1,Joe Namath:45:65,Gale Sayers:22:75"], ["1970 Topps", "O.J. Simpson:30:90,Lem Barney:5,Alan Page:12:59"],
  ["1972 Topps", "Roger Staubach:75:200,Joe Greene:18,John Riggins:12"], ["1973 Topps", "Franco Harris:28:89,Roger Staubach:12,Ken Stabler:18"], ["1976 Topps", "Jack Lambert:18:220,Roger Staubach:6,Terry Bradshaw:5"],
  ["1977 Topps", "Steve Largent:16:177,Walter Payton:16:360"], ["1978 Topps", "Tony Dorsett:16:315,Walter Payton:6:200"], ["1979 Topps", "Earl Campbell:12:390,Walter Payton:5,Terry Bradshaw:3"],
  ["1981 Topps", "Joe Montana:95:216,Walter Payton:4:400,Billy Sims:4:100"], ["1982 Topps", "Lawrence Taylor:24:434,Ronnie Lott:16:486,Joe Montana:7,Billy Sims:1"], ["1983 Topps", "Marcus Allen:7:294,Mike Singletary:6:38,Joe Montana:4,Billy Sims:.75"],
  ["1984 Topps", "Dan Marino:28:123,John Elway:30:63,Eric Dickerson:7:280,Walter Payton:3"], ["1985 Topps", "Warren Moon:7:251,Dan Marino:4,Joe Montana:4,Walter Payton:3"], ["1986 Topps", "Jerry Rice:75:161,Steve Young:12:374,Reggie White:12:275,Walter Payton:2"],
  ["1987 Topps", "Jim Kelly:4:362,Randall Cunningham:4:296,Jerry Rice:4"], ["1988 Topps", "Bo Jackson:6:327,Jerry Rice:2,Chris Spielman:.5"],
  ["1989 Topps Traded", "Barry Sanders:7:83T,Troy Aikman:4:70T,Deion Sanders:3:30T"], ["1990 Fleer", "Barry Sanders:1,Joe Montana:1"], ["1991 Topps Stadium Club", "Barry Sanders:1.5,Joe Montana:1.5,Dan Marino:1.5"],
  ["1998 Bowman", "Peyton Manning:14:1"], ["1998 Topps", "Peyton Manning:12:360"],
].flatMap(([set, who]) => product("Football", +set.slice(0, 4), set.slice(5), who, PLAIN, 1, "old").map((c) => ({ ...tagLions(c), modern: false })));

const old = (text: string) => text.trim().split("\n").flatMap((line) => {
  const [year, who] = line.trim().split("|");
  return product("Baseball", +year, "Topps", who, PLAIN, 1, "old").map((c) => ({ ...c, modern: false }));
});
export const BASEBALL_OLD = old(`
  1954|Hank Aaron:1100:128,Ernie Banks:520:94,Al Kaline:480:201
  1955|Roberto Clemente:1300:164,Sandy Koufax:650:123,Harmon Killebrew:120:124
  1956|Mickey Mantle:900:135,Hank Aaron:160:31,Roberto Clemente:180:33,Ted Williams:190:5,Sandy Koufax:140:79,Willie Mays:170:130,Jackie Robinson:220:30,Al Kaline:45:20
  1957|Mickey Mantle:650:95,Hank Aaron:150:20,Willie Mays:130:10,Frank Robinson:120:35,Brooks Robinson:150:328,Don Drysdale:60:18,Ted Williams:170:1,Al Kaline:35:125
  1958|Mickey Mantle:420:150,Willie Mays:90:5,Hank Aaron:85:30,Roger Maris:150:47,Sandy Koufax:75:187,Roberto Clemente:90:52,Al Kaline:28:70
  1959|Bob Gibson:260:514,Mickey Mantle:380:10,Willie Mays:75:50,Hank Aaron:70:380,Sandy Koufax:60:163,Roberto Clemente:80:478
  1960|Carl Yastrzemski:130:148,Mickey Mantle:330:350,Willie McCovey:70:316,Willie Mays:65:200,Hank Aaron:60:300,Al Kaline:18:50,Roberto Clemente:70:326,Sandy Koufax:50:343
  1961|Mickey Mantle:310:300,Willie Mays:60:150,Hank Aaron:65:415,Al Kaline:18:430,Juan Marichal:35:417,Ron Santo:30:35,Billy Williams:35:141,Sandy Koufax:45:344
  1962|Mickey Mantle:320:200,Willie Mays:60:300,Hank Aaron:55:320,Roger Maris:60:1,Lou Brock:60:387,Roberto Clemente:60:10,Sandy Koufax:45:5,Al Kaline:16:150
  1963|Pete Rose:480:537,Willie Stargell:60:553,Roberto Clemente:90:540,Al Kaline:16:25,Sandy Koufax:45:210,Willie Mays:55:300,Mickey Mantle:290:200,Hank Aaron:55:390
  1964|Mickey Mantle:240:50,Willie Mays:45:150,Hank Aaron:40:300,Pete Rose:70:125,Roberto Clemente:55:440,Al Kaline:14:250,Sandy Koufax:40:200
  1965|Steve Carlton:70:477,Mickey Mantle:260:350,Hank Aaron:45:170,Willie Mays:45:250,Pete Rose:60:207,Al Kaline:14:130,Sandy Koufax:45:300,Joe Morgan:25:16
  1966|Mickey Mantle:210:50,Willie Mays:55:1,Jim Palmer:45:126,Sandy Koufax:45:100,Roberto Clemente:50:300,Hank Aaron:45:500,Al Kaline:14:410
  1967|Mickey Mantle:210:150,Tom Seaver:380:581,Rod Carew:130:569,Al Kaline:12:30,Willie Mays:45:200,Hank Aaron:45:250,Roberto Clemente:45:400,Pete Rose:35:430
  1968|Nolan Ryan:520:177,Johnny Bench:110:247,Mickey Mantle:190:280,Roberto Clemente:40:150,Willie Mays:35:50,Hank Aaron:35:110,Al Kaline:11:240,Pete Rose:25:230,Denny McLain:6:40
  1969|Mickey Mantle:280:500,Reggie Jackson:180:260,Nolan Ryan:120:533,Rollie Fingers:22:597,Pete Rose:20:120,Willie Mays:30:190,Hank Aaron:30:100,Roberto Clemente:35:50,Johnny Bench:25:95,Al Kaline:10:410
  1970|Thurman Munson:45:189,Nolan Ryan:90:712,Al Kaline:12:640,Hank Aaron:28:500,Willie Mays:30:600,Johnny Bench:22:660,Pete Rose:20:580,Roberto Clemente:30:350
  1971|Thurman Munson:28:5,Nolan Ryan:70:513,Hank Aaron:28:400,Willie Mays:32:600,Roberto Clemente:35:630,Pete Rose:22:100,Bert Blyleven:10:26,Al Kaline:12:180
  1972|Carlton Fisk:28:79,Nolan Ryan:45:595,Willie Mays:22:49,Hank Aaron:22:299,Roberto Clemente:24:309,Pete Rose:16:559,Al Kaline:10:600
  1973|Mike Schmidt:110:615,Roberto Clemente:18:50,Hank Aaron:14:100,Willie Mays:16:305,Al Kaline:7:280,Nolan Ryan:20:220,Goose Gossage:8:174,Pete Rose:10:130
  1974|Dave Winfield:20:456,Hank Aaron:12:1,Nolan Ryan:16:20,Al Kaline:6:215
  1975|George Brett:65:228,Robin Yount:38:223,Jim Rice:9:616,Gary Carter:14:620,Hank Aaron:12:660,Nolan Ryan:18:500,Mike Schmidt:14:70,Keith Hernandez:6:623
  1976|Dennis Eckersley:14:98,George Brett:12:19,Nolan Ryan:12:330,Hank Aaron:12:550
  1977|Mark Fidrych:4:265,Andre Dawson:10:473,Dale Murphy:8:476,Nolan Ryan:12:650
  1978|Eddie Murray:22:36,Nolan Ryan:10:400
  1979|Ozzie Smith:28:116
  1980|Rickey Henderson:60:482
  1981|Kirk Gibson:3:315,Tim Raines:4:479,Harold Baines:3:347
  1982|Cal Ripken Jr.:22:21
  1983|Wade Boggs:9:498,Tony Gwynn:14:482,Ryne Sandberg:8:83
  1984|Don Mattingly:12:8,Darryl Strawberry:3:182
  1985|Roger Clemens:7:181,Mark McGwire:9:401,Dwight Gooden:3:620,Kirby Puckett:7:536
  1987|Barry Bonds:5:320,Bo Jackson:4:170,Mark McGwire:2:366,Barry Larkin:2:648,Jose Canseco:1:620
  1990|Frank Thomas:3:414,Sammy Sosa:1:692
  1991|Chipper Jones:2:333
  1993|Derek Jeter:8:98`);

const YEARS_TIGERS = [1979, 1980, 1981, 1982, 1983, 1984, 1985, 1986, 1987];
const TIGERS_80S = "Alan Trammell:1.5,Lou Whitaker:1.5,Jack Morris:1,Lance Parrish:.75";
export const TIGERS = [
  ...YEARS_TIGERS.flatMap((y) => ["Topps", ...(y >= 1981 ? ["Fleer", "Donruss"] : [])].flatMap((s) => product("Baseball", y, s, y >= 1981 ? `${TIGERS_80S},Kirk Gibson:1.5` : TIGERS_80S, PLAIN))).map((c) => ({ ...c, modern: false })),
  ...[2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019].flatMap((y) => product("Baseball", y, "Topps Chrome", "Miguel Cabrera:2", [["", 1], ["Refractor", 3]])),
  ...[2007, 2008, 2009, 2010, 2011, 2012, 2013].flatMap((y) => product("Baseball", y, "Topps", "Justin Verlander:1", PLAIN)),
  ...product("Baseball", 2023, "Bowman Draft", "Max Clark:6,Kevin McGonigle:12", [["1st Bowman", 1], ["1st Bowman Chrome", 1.8]]),
  ...product("Baseball", 2024, "Topps Chrome", "Colt Keith:1.5", [["Rookie", 1], ["Rookie Refractor", 3]]),
  ...product("Baseball", 2025, "Topps Chrome", "Jackson Jobe:2,Jace Jung:1", [["Rookie", 1], ["Rookie Refractor", 3]]),
];
const MLB_ROOKIES = {
  2018: "Shohei Ohtani:45:150,Ronald Acuna Jr.:32:193,Gleyber Torres:4,Rafael Devers:9,Ozzie Albies:5,Walker Buehler:3",
  2019: "Fernando Tatis Jr.:14:203,Vladimir Guerrero Jr.:14:201,Pete Alonso:7:204,Eloy Jimenez:2",
  2020: "Bo Bichette:5,Luis Robert:4,Yordan Alvarez:7,Gavin Lux:1,Kyle Lewis:1", 2021: "Jo Adell:2,Casey Mize:2,Alec Bohm:2,Ke'Bryan Hayes:1,Dylan Carlson:1",
  2022: "Bobby Witt Jr.:18,Julio Rodriguez:12,Spencer Torkelson:3,Hunter Greene:2,Oneil Cruz:3", 2023: "Corbin Carroll:5,Gunnar Henderson:9,Adley Rutschman:4,Michael Harris II:3",
  2024: "Elly De La Cruz:11,Jackson Chourio:9,Wyatt Langford:4,Evan Carter:2,Jackson Holliday:5,Yoshinobu Yamamoto:6", 2025: "Dylan Crews:5,James Wood:8,Roki Sasaki:8",
};
export const BASEBALL = [
  ...Object.entries(MLB_ROOKIES).flatMap(([y, who]) => product("Baseball", +y, "Topps Chrome", who, [["Rookie", 1], ["Rookie Refractor", 3]], 1, "rookie")),
  ...[2018, 2019, 2021, 2022, 2023, 2024].flatMap((y) => product("Baseball", y, "Topps Chrome", "Mike Trout:2.5,Aaron Judge:3,Shohei Ohtani:5,Mookie Betts:1.5,Juan Soto:2.5,Bryce Harper:1.5", [["", 1], ["Refractor", 3]], 1, "star")
    .filter((c) => !(y === 2018 && /Ohtani|Soto/.test(c.name)))),
  ...product("Baseball", 1987, "Fleer", "Barry Bonds:14:604", PLAIN), ...product("Baseball", 1989, "Upper Deck", "Randy Johnson:4:25,John Smoltz:2:17,Gary Sheffield:1:13", PLAIN),
  ...product("Baseball", 1990, "Leaf", "Frank Thomas:9:300,Sammy Sosa:2:220", PLAIN), ...product("Baseball", 1992, "Bowman", "Mariano Rivera:28:302,Mike Piazza:8:461", PLAIN),
];

export const HOCKEY = [
  ...product("Hockey", 1979, "O-Pee-Chee", "Gordie Howe:15:175,Guy Lafleur:5,Bobby Clarke:3", PLAIN, 1, "old"), ...product("Hockey", 1980, "O-Pee-Chee", "Ray Bourque:45:140,Mark Messier:60:289,Wayne Gretzky:70:250", PLAIN, 1, "old"),
  ...product("Hockey", 1985, "O-Pee-Chee", "Mario Lemieux:160:9,Wayne Gretzky:15:120", PLAIN, 1, "old"), ...product("Hockey", 1986, "O-Pee-Chee", "Patrick Roy:90:53,Wayne Gretzky:9:3", PLAIN, 1, "old"),
  ...product("Hockey", 1990, "Score", "Jaromir Jagr:2,Eric Lindros:1,Martin Brodeur:4", PLAIN, 1, "old"), ...product("Hockey", 1990, "Upper Deck", "Sergei Fedorov:3,Jaromir Jagr:3,Mike Modano:1", PLAIN, 1, "old"),
  ...product("Hockey", 1991, "Upper Deck", "Nicklas Lidstrom:3,Dominik Hasek:2,Peter Forsberg:2", PLAIN, 1, "old"),
  ...product("Hockey", 2005, "Upper Deck Young Guns", "Alexander Ovechkin:700:443,Henrik Lundqvist:60,Ryan Getzlaf:18,Corey Perry:15", PLAIN, 1, "rookie"),
  ...product("Hockey", 2007, "Upper Deck Young Guns", "Carey Price:140,Jonathan Toews:90,Patrick Kane:120", PLAIN, 1, "rookie"), ...product("Hockey", 2008, "Upper Deck Young Guns", "Steven Stamkos:85", PLAIN, 1, "rookie"),
  ...product("Hockey", 2015, "Upper Deck Young Guns", "Jack Eichel:28:451,Dylan Larkin:22,Mikko Rantanen:35,Artemi Panarin:22", PLAIN, 1, "rookie"), ...product("Hockey", 2016, "Upper Deck Young Guns", "Auston Matthews:130:201,Mitch Marner:35,Matthew Tkachuk:32,Patrik Laine:9", PLAIN, 1, "rookie"),
  ...product("Hockey", 2018, "Upper Deck Young Guns", "Elias Pettersson:16,Rasmus Dahlin:25,Brady Tkachuk:22,Andrei Svechnikov:14", PLAIN, 1, "rookie"), ...product("Hockey", 2019, "Upper Deck Young Guns", "Cale Makar:180:493,Jack Hughes:55:201,Quinn Hughes:60,Kirby Dach:4", PLAIN, 1, "rookie"),
  ...product("Hockey", 2020, "Upper Deck Young Guns", "Kirill Kaprizov:110:451,Alexis Lafreniere:12:201,Jason Robertson:22,Tim Stutzle:22", PLAIN, 1, "rookie"), ...product("Hockey", 2021, "Upper Deck Young Guns", "Lucas Raymond:18,Cole Caufield:20,Trevor Zegras:9", PLAIN, 1, "rookie"),
  ...product("Hockey", 2022, "Upper Deck Young Guns", "Matty Beniers:9,Wyatt Johnston:12,Juraj Slafkovsky:12", PLAIN, 1, "rookie"), ...product("Hockey", 2023, "Upper Deck Young Guns", "Adam Fantilli:12,Leo Carlsson:16,Simon Edvinsson:4", PLAIN, 1, "rookie"),
  ...product("Hockey", 2024, "Upper Deck Young Guns", "Macklin Celebrini:95,Matvei Michkov:30,Lane Hutson:25", PLAIN, 1, "rookie"),
];

export const SOCCER = [
  ...product("Soccer", 2014, "Prizm World Cup", "Lionel Messi:22,Cristiano Ronaldo:18,Neymar Jr.:6,James Rodriguez:3,Luis Suarez:3,Thomas Muller:3", [["", 1], ["Silver", 4]]),
  ...product("Soccer", 2018, "Prizm World Cup", "Kylian Mbappe:22,Lionel Messi:14,Cristiano Ronaldo:12,Neymar Jr.:3,Luka Modric:3,Harry Kane:2,Kevin De Bruyne:2,Mohamed Salah:3,Antoine Griezmann:1", [["", 1], ["Silver", 4]]),
  ...product("Soccer", 2022, "Prizm World Cup", "Lionel Messi:9,Kylian Mbappe:5,Cristiano Ronaldo:7,Jude Bellingham:7,Pedri:3,Gavi:3,Jamal Musiala:4,Bukayo Saka:3,Vinicius Junior:3,Christian Pulisic:2,Luka Modric:1", [["", 1], ["Silver", 4]]),
  ...product("Soccer", 2020, "Topps Chrome UEFA", "Kylian Mbappe:4,Lionel Messi:8,Cristiano Ronaldo:6,Ansu Fati:1,Robert Lewandowski:2", [["", 1], ["Refractor", 3]]),
];
const F1 = "Lewis Hamilton:9,Max Verstappen:10,Charles Leclerc:6,Lando Norris:9,George Russell:4,Carlos Sainz:3,Pierre Gasly:1.5,Alexander Albon:1.5,Daniel Ricciardo:2.5,Sebastian Vettel:3,Kimi Raikkonen:3,Valtteri Bottas:1,Sergio Perez:1,Lance Stroll:1,Esteban Ocon:1";
export const ODD = {
  f1: [...product("Racing", 2020, "Topps Chrome Formula 1", F1, [["", 2], ["Refractor", 7]]), ...product("Racing", 2021, "Topps Chrome Formula 1", F1, [["", 1], ["Refractor", 3]])],
  wrestling: product("Wrestling", 2022, "Prizm WWE", "Roman Reigns:2,Becky Lynch:2,Charlotte Flair:2,Bianca Belair:2,The Rock:4,John Cena:3,Undertaker:3,AJ Styles:1,Rey Mysterio:1", [["", 1], ["Silver", 4]]),
  ufc: product("UFC", 2021, "Prizm UFC", "Conor McGregor:6,Khabib Nurmagomedov:6,Jon Jones:4,Israel Adesanya:3,Amanda Nunes:2,Dustin Poirier:2,Max Holloway:3,Alexander Volkanovski:3,Kamaru Usman:1,Sean O'Malley:4", [["", 1], ["Silver", 4]]),
  oddities: [
    ...product("Non-sport", 1985, "Garbage Pail Kids Series 1", "Evil Eddie:90:1b,Junkfood John:45:2a,Ray Decay:40:2b,Up Chuck:45:3a,Heavin' Steven:40:3b,Fryin' Brian:50:4a,Electric Bill:45:4b,Dead Ted:75:5a,Jay Decay:65:5b,Art Apart:35:6a,Busted Bob:35:6b,Stormy Heather:35:7a,April Showers:35:7b,Blasted Billy:160:8b,Boozin' Bruce:40:9a,Tee-Vee Stevie:40:10a,Itchy Ritchie:35:11a,Furry Fran:35:12a,Hairy Mary:35:12b", PLAIN),
  ].map((c) => ({ ...c, modern: false })),
  marvel: [
    ...product("Marvel", 1990, "Marvel Universe", "Spider-Man:4,Wolverine:4,Hulk:2,Thor:2,Iron Man:3,Captain America:3,Magneto:3,Doctor Doom:3,Silver Surfer:2,Punisher:2", PLAIN),
    ...product("Marvel", 1992, "Marvel Masterpieces", "Spider-Man:5,Hulk:2,Thanos:5,Venom:5,Cable:2,Gambit:4,Rogue:3,Storm:3,Psylocke:4,Silver Surfer:3,Magneto:3", PLAIN),
  ].map((c) => ({ ...c, modern: false })),
};
/** One for a dollar in the long box: rookies and stars nobody grades. */
export const DOLLAR = [...BASKETBALL, ...FOOTBALL, ...BASEBALL, ...FOOTBALL_OLD, ...TIGERS].filter((c) => c.dollars <= 3);
