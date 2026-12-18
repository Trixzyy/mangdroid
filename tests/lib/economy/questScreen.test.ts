import { parseCustomId } from "@core/button";
import { type EconomyAccount } from "@database/models/economy.schema";
import { isQuestTab, questScreen, type QuestView } from "@lib/economy/questScreen.util";
import { buttonsOf, componentCount, duplicateIds, textOf } from "@tests/helpers/containers";

const OWNER = "222222222222222222";
const NOW = Date.UTC(2026, 11, 8, 12);

function view(overrides: Partial<QuestView> = {}, account: Partial<EconomyAccount> = {}): QuestView {
	return {
		tab: "today",
		questRate: 100,
		now: NOW,
		account: {
			quests: {
				day: "2026-12-08",
				ids: ["work_2", "scout_2", "daily"],
				progress: { work: 2, scout: 1, daily: 1 },
				claimed: ["daily"],
				bonus: false,
			},
			achievements: [{ id: "first_shift", at: new Date(NOW) }],
			deeds: {},
			worked: 3,
			heistSuccess: 0,
			dailyStreak: 1,
			prestige: 0,
			wallet: 400_000,
			bank: 50_000,
			house: null,
			...account,
		},
		...overrides,
	};
}

const button = (rendered: ReturnType<typeof questScreen>, label: string) =>
	buttonsOf(rendered).filter((entry) => entry.label === label);

describe("questScreen", () => {
	it("offers Claim only beside a finished quest that has not been paid", () => {
		const rendered = questScreen(view(), OWNER);

		expect(
			button(rendered, "Claim").map((entry) => [parseCustomId(entry.custom_id as string).args[0], entry.disabled]),
		).toEqual([
			["work_2", false],
			["scout_2", true],
		]);
		expect(button(rendered, "Claimed")[0]?.disabled).toBe(true);
		expect(textOf(rendered)).toContain("bonus of **🪙 500 mesos**");
	});

	/** The router lets only the person whose id is last press a button. */
	it("puts the owner last in every custom id, with none repeated, inside Discord's 40 components", () => {
		for (const tab of ["today", "badges", "prestige"] as const) {
			for (const confirming of [false, true]) {
				const rendered = questScreen(view({ tab, confirming }), OWNER);
				expect(buttonsOf(rendered).map((entry) => parseCustomId(entry.custom_id as string).args.at(-1))).toEqual(
					buttonsOf(rendered).map(() => OWNER),
				);
				expect(duplicateIds(rendered)).toEqual([]);
				expect(componentCount(rendered)).toBeLessThanOrEqual(40);
			}
		}
	});

	it("scales rewards by the server's quest rate", () => {
		expect(textOf(questScreen(view({ questRate: 200 }), OWNER))).toContain("pays 🪙 800 mesos");
	});

	it("lists achievements with progress and marks those earned", () => {
		const shown = textOf(questScreen(view({ tab: "badges" }), OWNER));

		expect(shown).toContain("1 of 17 earned");
		expect(shown).toContain("✅ **Clocked in**");
		expect(shown).toContain("**Hard worker**: Work 50 shifts (3 / 50)");
	});

	it("greys prestige out until it is affordable, then asks before anything is given up", () => {
		const short = questScreen(view({ tab: "prestige" }), OWNER);
		expect(button(short, "Need 50,000 mesos more")[0]?.disabled).toBe(true);

		const rich = view({ tab: "prestige" }, { wallet: 600_000 });
		expect(button(questScreen(rich, OWNER), "Prestige")[0]?.disabled).toBe(false);
		const asking = questScreen({ ...rich, confirming: true }, OWNER);
		expect(textOf(asking)).toContain("cannot be undone");
		expect(parseCustomId(button(asking, "Prestige to 1")[0]?.custom_id as string)).toMatchObject({
			action: "yes",
			args: ["0", OWNER],
		});
	});

	it("says when the top prestige is reached and offers no button", () => {
		const rendered = questScreen(view({ tab: "prestige" }, { prestige: 10 }), OWNER);
		expect(textOf(rendered)).toContain("reached the top");
		expect(buttonsOf(rendered).filter((entry) => String(entry.label).startsWith("Prestige"))).toHaveLength(1);
	});

	it("reads only the tabs it has", () => {
		expect([isQuestTab("today"), isQuestTab("prestige"), isQuestTab("nope"), isQuestTab(undefined)]).toEqual([
			true,
			true,
			false,
			false,
		]);
	});
});
