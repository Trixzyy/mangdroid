import { ButtonStyle } from "discord.js";
import { card, fact, factsInline, linesOf } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { buttonsOf, textOf } from "@tests/helpers/containers";

describe("fact", () => {
	it("writes a label and its value, zero included, and nothing at all without one", () => {
		expect(fact("Bank", "5 mesos")).toBe("**Bank** 5 mesos");
		expect(fact("Bank", 0)).toBe("**Bank** 0");
		for (const missing of [undefined, null, false, "", "  "] as const) expect(fact("Pet", missing)).toBeUndefined();
	});
});

it("joins only the parts that say something", () => {
	expect(linesOf("one", undefined, "", "two")).toBe("one\ntwo");
	expect(factsInline("one", null, "two")).toBe("one · two");
	expect(factsInline(undefined, "")).toBeUndefined();
});

describe("card", () => {
	/** "None" under a heading is a row the reader has to read to learn there was nothing to read. */
	it("leads with the headline and drops a section with nothing to say, title and all", () => {
		const text = textOf(
			card({
				category: "economy",
				icon: "bank",
				title: "Title",
				headline: ["**The fact**", undefined],
				sections: [
					{ title: "Empty", lines: [fact("Pet", null), undefined] },
					{ icon: "trophy", title: "Full", lines: [fact("Wins", 3)] },
				],
				hint: "Small print",
			}),
		);

		expect(text).toBe("## 🏦 Title\n**The fact**\n### 🏆 Full\n**Wins** 3\n-# Small print");
	});

	it("puts what just happened first and the controls last", () => {
		const rendered = card({
			category: "economy",
			emoji: "🐹",
			title: "Hammy",
			note: "Fed.",
			headline: ["Happy"],
			controls: [row(button({ id: "pet:feed:1", label: "Feed", style: ButtonStyle.Success }))],
		});

		expect(textOf(rendered)).toBe("Fed.\n## 🐹 Hammy\nHappy");
		expect(buttonsOf(rendered)).toHaveLength(1);
	});
});
