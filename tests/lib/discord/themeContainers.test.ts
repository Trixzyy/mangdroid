import { resolveColor } from "discord.js";
import { container } from "@lib/discord/containers.util";
import { text } from "@lib/discord/containers.util";

describe("themed containers", () => {
	it("resolves a themed economy category instead of falling back to blurple", () => {
		const built = container({ category: "economy", parts: [text("Theme preview")] });
		expect(built.data.accent_color).toBe(resolveColor("#ff9f1c"));
	});
});
