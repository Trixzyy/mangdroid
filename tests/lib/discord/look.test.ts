import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { card } from "@lib/discord/card.util";
import { embed } from "@lib/discord/embeds.util";

const SRC = join(__dirname, "..", "..", "..", "src");

const textOf = (message: ReturnType<typeof card>): string => {
	const [box] = message.components as unknown as { toJSON(): { components: { content?: string }[] } }[];
	return box?.toJSON().components[0]?.content ?? "";
};

describe("the bot's one look", () => {
	it("opens an embed and a card with the same heading, led by the category's icon", () => {
		const opened = "## 🎲 Dice";
		expect(embed({ category: "games", title: "Dice", description: "Six" }).toJSON().description).toBe(`${opened}\nSix`);
		expect(textOf(card({ category: "games", title: "Dice", headline: ["Six"] }))).toBe(`${opened}\nSix`);
	});

	it("leaves a title in somebody else's words as they wrote it", () => {
		expect(embed({ category: "community", icon: null, title: "A post", description: "x" }).toJSON().title).toBe(
			"A post",
		);
		expect(embed({ colour: "Red", title: "Their own", description: "x" }).toJSON().title).toBe("Their own");
	});

	it("puts a gap after the one fact a card leads with", () => {
		expect(textOf(card({ category: "games", title: "Dice", headline: ["Six", "You won", "Again?"] }))).toBe(
			"## 🎲 Dice\nSix\n\nYou won\nAgain?",
		);
	});

	/** A heading typed by hand drifts from the rest, which is how the bot came to have three kinds. */
	it("has no heading typed without an icon", () => {
		const bare = readdirSync(SRC, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".ts"))
			.flatMap((file) =>
				[...readFileSync(join(SRC, file), "utf8").matchAll(/["'`]## (?!\$\{)/g)].map(() => file.split("\\").join("/")),
			);
		expect(bare).toEqual([]);
	});
});
