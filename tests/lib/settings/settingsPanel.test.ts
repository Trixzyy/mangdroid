import { ButtonStyle } from "discord.js";
import { settingsPanel, statusValue } from "@lib/settings/settingsPanel.util";

describe("settingsPanel", () => {
	const panel = settingsPanel({
		id: "treasure",
		category: "economy",
		title: "Treasure drops",
		fields: [
			{ label: "Status", value: statusValue(true) },
			{ label: "Drop size", value: "10–500" },
		],
		actions: [
			{ action: "toggle", label: "Turn off", style: ButtonStyle.Danger },
			{ action: "edit-amount", label: "Drop size" },
		],
	});

	/** Every setting is visible with its current value beside it. */
	it("shows each setting as a field with its current value", () => {
		const fields = panel.embeds[0]?.toJSON().fields;

		expect(fields?.map((field) => field.name)).toEqual(["Status", "Drop size"]);
		expect(fields?.[1]?.value).toBe("10–500");
	});

	/** Discord rejects a row of more than five, so long panels have to wrap. */
	it("wraps more than five actions onto another row", () => {
		const many = settingsPanel({
			id: "x",
			category: "economy",
			title: "Many",
			fields: [],
			actions: Array.from({ length: 7 }, (_unused, index) => ({ action: `a${index}`, label: `A${index}` })),
		});

		expect(many.components).toHaveLength(2);
		expect(many.components[0]?.components).toHaveLength(5);
		expect(many.components[1]?.components).toHaveLength(2);
	});
});
