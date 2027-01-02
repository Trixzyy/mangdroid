import { type Embed } from "discord.js";

/**
 * Headings and small print, which the transcript library leaves as typed. Each is marked in the words before they are
 * drawn and becomes an element afterwards, so one inside code, or escaped, still reads as it was written.
 */

const STYLES: readonly { typed: string; mark: string; tag: string; style: string }[] = [
	{ typed: "#", mark: "\uE001", tag: "h1", style: "font-size:1.5em;font-weight:700;line-height:1.35;margin:8px 0 4px" },
	{
		typed: "##",
		mark: "\uE002",
		tag: "h2",
		style: "font-size:1.25em;font-weight:700;line-height:1.35;margin:8px 0 4px",
	},
	{ typed: "###", mark: "\uE003", tag: "h3", style: "font-size:1em;font-weight:700;line-height:1.35;margin:8px 0 4px" },
	{ typed: "-#", mark: "\uE004", tag: "div", style: "font-size:0.8em;opacity:0.75" },
];

const MARKS = /[\uE001-\uE004]/g;
const TYPED = /^((?:>>> |> )?)(#{1,3}|-#) +(?=\S)/gm;

/** Where Discord reads a heading: a message's own words, a quote, and an embed's text. */
const HOLDS_HEADINGS = new Set([
	"discord-message",
	"discord-quote",
	"discord-embed-description",
	"discord-embed-field",
]);

const ENDS_LINE = new Set(["br", "discord-quote", "discord-code-block"]);
const TOKEN = /<[^>]*>|[^<]+/g;
const TAG = /^<(\/?)([a-z][a-z\d-]*)/i;
const VOID = new Set(["br", "img"]);

const styleOf = (mark: string): (typeof STYLES)[number] | undefined => STYLES.find((each) => each.mark === mark);

const asTyped = (text: string): string => text.replace(MARKS, (mark) => `${styleOf(mark)?.typed ?? ""} `);

/** Marks each heading in text from Discord; a mark somebody typed themselves is dropped. */
export function markHeadings(text: string): string {
	return text
		.replace(MARKS, "")
		.replace(
			TYPED,
			(_whole, quote: string, typed: string) => quote + (STYLES.find((each) => each.typed === typed)?.mark ?? ""),
		);
}

/** A view over the embed, since discord.js keeps the one it handed over in its cache. */
export function markEmbed(embed: Embed): Embed {
	return Object.create(embed, {
		description: { value: embed.description === null ? null : markHeadings(embed.description) },
		fields: { value: embed.fields.map((field) => ({ ...field, value: markHeadings(field.value) })) },
	}) as Embed;
}

/** Turns the marks in a drawn page into elements, each ending with its line, and puts back any that is not a heading. */
export function drawHeadings(html: string): string {
	const start = html.indexOf("<discord-messages");
	if (start === -1) return asTyped(html);

	const out: string[] = [];
	const open: string[] = [];
	let heading: { tag: string; depth: number } | null = null;
	const end = (): void => {
		if (heading !== null) out.push(`</${heading.tag}>`);
		heading = null;
	};

	for (const [token] of html.slice(start).matchAll(TOKEN)) {
		const tag = TAG.exec(token);
		if (tag === null) {
			const style = HOLDS_HEADINGS.has(open.at(-1) ?? "") ? styleOf(token.charAt(0)) : undefined;
			if (style === undefined) {
				out.push(asTyped(token));
				continue;
			}
			end();
			out.push(`<${style.tag} style="${style.style}">`, asTyped(token.slice(1)));
			heading = { tag: style.tag, depth: open.length };
			continue;
		}

		const name = tag[2]!.toLowerCase();
		const closing = tag[1] === "/";
		if (heading !== null && open.length === (heading as { depth: number }).depth) {
			if (closing || ENDS_LINE.has(name) || token.includes(' slot="')) {
				end();
				// The element ends its own line, so the break after it would leave an empty one.
				if (name === "br") continue;
			}
		}
		if (closing) open.pop();
		else if (!VOID.has(name) && !token.endsWith("/>")) open.push(name);
		out.push(asTyped(token));
	}
	return asTyped(html.slice(0, start)) + out.join("");
}
