import { tuningPanel } from "@lib/economy/tuningPanel.util";
import { DEFAULT_TUNING } from "@testify/shared";
import { componentCount, textOf } from "@tests/helpers/containers";

const OWNER = "111111111111111111";

describe("tuningPanel", () => {
	/** Eight rate pickers with a caption each took the panel to 46 components, and Discord refused `/economy settings` with 50035. */
	it("stays inside Discord's 40 components, with a note too", () => {
		expect(componentCount(tuningPanel(DEFAULT_TUNING, OWNER))).toBeLessThanOrEqual(40);
		expect(componentCount(tuningPanel(DEFAULT_TUNING, OWNER, "Pay set to 150%."))).toBeLessThanOrEqual(40);
	});

	it("names each setting in its options, since the selects have no caption", () => {
		const rendered = JSON.stringify(tuningPanel({ ...DEFAULT_TUNING, payRate: 150 }, OWNER));

		for (const label of [
			"Pay: ",
			"Cooldowns: ",
			"Passive income: ",
			"Gathering: ",
			"Pet strength: ",
			"Quests: ",
			"XP: ",
			"XP cooldown: ",
		]) {
			expect(rendered).toContain(label);
		}
		expect(rendered).toContain("Scales /daily, /work and /beg.");
		expect(textOf(tuningPanel(DEFAULT_TUNING, OWNER))).not.toContain("**Pay**");
	});

	it("says what a new account can send, and that 0 is no limit", () => {
		expect(textOf(tuningPanel(DEFAULT_TUNING, OWNER))).toContain("100,000 mesos a day in their first week");
		expect(textOf(tuningPanel({ ...DEFAULT_TUNING, newAccountSend: 0 }, OWNER))).toContain("No limit");
	});
});
