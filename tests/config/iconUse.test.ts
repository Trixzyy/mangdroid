import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { readIconUses, sourceFiles } from "../../scripts/iconUses";
import { type IconDefinition, ICONS, type IconName, iconVersions } from "@config/icons";

const ROOT = join(__dirname, "..", "..");
const SRC = join(ROOT, "src");

function files(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
	);
}

const SOURCES = files(SRC).map((path) => ({
	path: relative(ROOT, path).split("\\").join("/"),
	text: readFileSync(path, "utf8"),
}));

/** Where a standard emoji is the right thing, by file, with the characters each may hold. */
const STANDARD_EMOJI: Record<string, { reason: string; emoji?: string }> = {
	"src/config/icons.ts": { reason: "each icon's Unicode fallback" },
	"src/lib/economy/pets.util.ts": { reason: "pets keep their own emoji" },
	"src/lib/economy/shop.util.ts": { reason: "items, houses, businesses and jobs keep their own emoji" },
	"src/lib/economy/gathering.util.ts": { reason: "catches, tools and places keep their own emoji" },
	"src/lib/economy/fishingSpots.util.ts": { reason: "fishing spots keep their own emoji, as the other places do" },
	"src/lib/economy/petTrips.util.ts": { reason: "the places a pet goes keep their own emoji", emoji: "🔒⛲🌲⚓🥭" },
	"src/database/models/economy.schema.ts": { reason: "an item's stored emoji", emoji: "📦🏠🏢" },
	"src/database/models/tickets.schema.ts": { reason: "a ticket button's emoji, which a server chooses", emoji: "🎫" },
	"src/lib/giveaways/giveawayReactions.util.ts": { reason: "the reaction members used to enter with", emoji: "🎉" },
	"src/lib/modmail/modmailActions.util.ts": { reason: "a reaction, which works before the sync", emoji: "✅" },
	"src/lib/ideas/ideaPanel.util.ts": { reason: "the vote buttons, which the set has no icon for", emoji: "👍👎" },
	"src/commands/fun/how.command.ts": { reason: "each meter is its emoji", emoji: "🌈🤨🤓🥺🍺🍁" },
	"src/core/terminal.ts": { reason: "the terminal, never Discord", emoji: "✔✖" },
};

const PICTOGRAPH = /\p{Extended_Pictographic}|\u{FE0F}|\u{20E3}/gu;

/** Approved `plainIcon` callers: only where Discord draws no custom emoji and the icon cannot move out. */
const PLAIN_ICON_ALLOWED: readonly string[] = [];

describe("icons in the source", () => {
	/** The interface uses only the bot's own icons; an emoji typed into a line is one the sync never reaches. */
	it("holds no standard emoji outside the fallbacks and the item data", () => {
		const found: string[] = [];
		for (const { path, text } of SOURCES) {
			const allowed = STANDARD_EMOJI[path];
			if (allowed !== undefined && allowed.emoji === undefined) continue;
			text.split("\n").forEach((line, index) => {
				for (const [character] of line.matchAll(PICTOGRAPH)) {
					if (character === "\u{FE0F}" || allowed?.emoji?.includes(character) === true) continue;
					found.push(`${path}:${String(index + 1)} ${character}`);
				}
			});
		}
		expect(found).toEqual([]);
	});

	/** A custom emoji in an embed title, a label or a choice shows as its raw text, so its stand-in is a last resort. */
	it("calls plainIcon only from the approved places", () => {
		const callers = SOURCES.filter(({ path, text }) => path !== "src/core/emoji.ts" && /\bplainIcon\(/.test(text)).map(
			({ path }) => path,
		);
		expect(callers).toEqual(PLAIN_ICON_ALLOWED);
	});

	/** A glyph the code asks for but icons.ts never declares is never built or uploaded, so it falls back to the tile. */
	it("declares every version the code asks for", () => {
		const { needs } = readIconUses(sourceFiles(ROOT));
		const missing: string[] = [];
		for (const [name, versions] of needs) {
			if (!(name in ICONS)) {
				missing.push(`${name} is not an icon`);
				continue;
			}
			const declared: IconDefinition = ICONS[name as IconName];
			const built = iconVersions(name as IconName);
			for (const version of versions) {
				const has = version === "animatedGlyph" ? declared.animatedGlyph === true : built.includes(version);
				if (!has) missing.push(`${name} ${version}`);
			}
		}
		expect(missing).toEqual([]);
	});
});
