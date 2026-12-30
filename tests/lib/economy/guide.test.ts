import { setWebsite } from "@core/website";
import { guideLink, smallLink } from "@lib/economy/guide.util";

describe("links to the economy guide", () => {
	afterEach(() => {
		setWebsite(null);
	});

	it("points a screen at its own topic", () => {
		setWebsite("https://bot.example.com/");

		expect(guideLink("heists")).toBe("[How heists work](https://bot.example.com/docs/economy-together#heists)");
		expect(smallLink("pets")).toBe("\n-# [How pets work](https://bot.example.com/docs/economy-pets#what-a-pet-does)");
	});

	it("says nothing when there is no website members can open", () => {
		expect(guideLink("heists")).toBeUndefined();
		expect(smallLink("heists")).toBe("");
	});
});
