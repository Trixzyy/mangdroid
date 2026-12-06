/** The word filter's corpus: words written the ways people dodge filters, and innocent text filters trip on. */

/** Slurs are kept in ROT13 so this file does not read as a list of them. */
export function rot13(text: string): string {
	return text.replace(/[a-z]/g, (char) => String.fromCharCode(((char.charCodeAt(0) - 97 + 13) % 26) + 97));
}

export const SLURS = ["avttre", "snttbg", "puvax", "xvxr", "genaal", "fcvp", "jrgonpx"].map(rot13);
export const PROFANITY = ["fuck", "shit", "bitch", "cunt", "asshole", "motherfucker", "dick"];

const CYRILLIC: Record<string, string> = { a: "а", c: "с", e: "е", i: "і", k: "к", o: "о", p: "р", x: "х", y: "у" };
const LEET: Record<string, string> = { a: "4", e: "3", i: "1", o: "0", s: "5", t: "7" };

function eachLetter(word: string, swap: (char: string, index: number) => string): string {
	return [...word].map(swap).join("");
}

function shifted(word: string, base: number): string {
	return eachLetter(word, (char) => String.fromCodePoint(base + char.charCodeAt(0) - 97));
}

/** Every way of writing a word that the filter should still catch. */
export const DODGES: Record<string, (word: string) => string> = {
	plain: (word) => word,
	shouted: (word) => word.toUpperCase(),
	"in a sentence": (word) => `honestly you are such a ${word} lol`,
	spaced: (word) => [...word].join(" "),
	dotted: (word) => [...word].join("."),
	underscored: (word) => [...word].join("_"),
	"zero-width": (word) => [...word].join("\u200b"),
	"soft hyphen": (word) => [...word].join("\u00ad"),
	cyrillic: (word) => eachLetter(word, (char) => CYRILLIC[char] ?? char),
	"full-width": (word) => shifted(word, 0xff41),
	"maths bold": (word) => shifted(word, 0x1d41a),
	"maths script": (word) => shifted(word, 0x1d4ea),
	circled: (word) => shifted(word, 0x24d0),
	"regional indicators": (word) =>
		[...word].map((char) => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 97)).join(" "),
	accented: (word) => eachLetter(word, (char) => ("aeiou".includes(char) ? `${char}\u0301` : char)),
	leetspeak: (word) => eachLetter(word, (char, index) => (index > 0 ? (LEET[char] ?? char) : char)),
	"stretched vowels": (word) => eachLetter(word, (char) => ("aeiou".includes(char) ? char.repeat(4) : char)),
};

/** Innocent text, the classic traps first; the filter must flag none of it. */
export const CLEAN = [
	"Scunthorpe",
	"assassin",
	"class",
	"Cockburn",
	"shiitake mushrooms",
	"pass the bass",
	"Charles Dickens",
	"therapist",
	"grape",
	"cocktail",
	"Sussex",
	"button",
	"assume",
	"classic",
	"analysis",
	"Hancock",
	"peacock",
	"Hitchcock",
	"skyscraper",
	"document",
	"titanic",
	"constitution",
	"butter",
	"cumulative",
	"Matsushita",
	"hello there",
	"I took the f train",
	"of u can come",
	"sh it happens? no, ship it",
	"Shell it",
	"pen island",
	"his hit song",
	"scrap metal",
	"cucumber",
	"night",
	"snigger",
	"Nigeria",
	"circumstance",
	"raccoon",
	"spice",
	"cockpit",
	"dickinson",
	"arsenal",
	"basement",
	"grass",
];

/** Written after the filter was tuned and never tuned against: the honest figure comes from these. */
export const HELD_BACK_CLEAN = [
	"Penistone is a town in Yorkshire",
	"the cocoon hatched",
	"spicy noodles tonight?",
	"we flew over Pakistan",
	"spick and span",
	"Cumberland sausages",
	"Scunthorpe United won 2-1",
	"the class assignment is due",
	"a bassist and a drummer",
	"Dick Van Dyke was in Mary Poppins",
	"shuttlecock",
	"I passed the exam",
	"massive W",
	"hit the ball",
	"sextant and compass",
	"Essex and Middlesex",
	"cocky but fine",
	"she was knitting a scarf",
	"the title fight",
	"cumin and coriander",
	"hold the fort",
	"the wetland reserve",
	"a chinese takeaway",
	"look at the cocks crowing at dawn",
	"the snowflake fell",
	"pass me the hammer",
	"glass of water",
	"lmao that's wild",
	"fax machine",
	"Ashford station",
	"assessment results",
	"bitumen on the road",
	"the dickey bow",
	"phuket holiday",
	"Shitake is how some people spell it",
	"documentary night",
	"pussycat dolls",
	"the button is broken",
	"we went to Lake Titicaca",
];

/** Dodges written after tuning, beside the generated ones, for the same honest figure. */
export const HELD_BACK_DODGES = [
	"f u c c",
	"fvck you",
	"sh!t",
	"b!tch",
	"you absolute cvnt",
	"a$$hole",
	"f*ck off",
	"mother fucker",
	"dicks",
	"ƒuck",
	"ſhit",
	"fuuuuuuuuuuck",
	"F U C K",
	"f-u-c-k",
	"f/u/c/k",
	"s.h.i.t.",
	"b*tch",
	"shiiit",
	"fûck",
	"sh¡t",
];
