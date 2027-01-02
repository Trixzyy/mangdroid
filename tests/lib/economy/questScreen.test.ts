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
			businesses: [],
			...account,
		},
		...overrides,
	};
}

const WEEK = { week: "2026-12-07", trips: 120, target: 110, mine: 14, paid: false };
const LAST = { week: "2026-11-30", trips: 100, target: 100, mine: 10, paid: false };
const GOAL_STATUS = { current: WEEK, last: LAST };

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
		expect(textOf(rendered)).toContain("bonus of **500 mesos**");
	});

	/** The router lets only the person whose id is last press a button. */
	it("puts the owner last in every custom id, with none repeated, inside Discord's 40 components", () => {
		for (const tab of ["today", "goal", "badges", "prestige"] as const) {
			for (const confirming of [false, true]) {
				const rendered = questScreen(view({ tab, confirming, goal: GOAL_STATUS }), OWNER);
				expect(buttonsOf(rendered).map((entry) => parseCustomId(entry.custom_id as string).args.at(-1))).toEqual(
					buttonsOf(rendered).map(() => OWNER),
				);
				expect(duplicateIds(rendered)).toEqual([]);
				expect(componentCount(rendered)).toBeLessThanOrEqual(40);
			}
		}
	});

	it("scales rewards by the server's quest rate", () => {
		expect(textOf(questScreen(view({ questRate: 200 }), OWNER))).toContain("pays 800 mesos");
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

	it("counts businesses, and warns about a bag or a finished quest that would be lost", () => {
		const businesses = [{ businessId: "coffee_shop", value: 90_000 }] as never;
		const bag = [{ itemId: "carp", quantity: 4 }];
		const shown = questScreen(view({ tab: "prestige" }, { businesses }), OWNER);
		expect(textOf(shown)).toContain("You are worth **540,000** of **500,000** mesos");

		const asking = textOf(questScreen(view({ tab: "prestige", confirming: true }, { businesses, bag }), OWNER));
		expect(asking).toContain("Businesses: 90,000 mesos");
		expect(asking).toContain("**4 catches**");
		expect(asking).toContain("**1 finished quest** not claimed");

		const tidy = questScreen(view({ tab: "prestige", confirming: true }, { quests: null }), OWNER);
		expect(textOf(tidy)).not.toContain("This is lost too");
	});

	it("shows what a quest pays with the prestige added", () => {
		expect(textOf(questScreen(view({}, { prestige: 3 }), OWNER))).toContain("pays 460 mesos");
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

describe("the server goal's tab", () => {
	const claims = (goal: QuestView["goal"]) =>
		button(questScreen(view({ tab: "goal", ...(goal === undefined ? {} : { goal }) }), OWNER), "Claim").map((entry) => [
			parseCustomId(entry.custom_id as string).args[0],
			entry.disabled,
		]);

	it("offers this week's share and last week's while both can be claimed", () => {
		expect(claims(GOAL_STATUS)).toEqual([
			["2026-12-07", false],
			["2026-11-30", false],
		]);
	});

	it("keeps Claim shut until the goal is reached and the member did their part, and drops a paid last week", () => {
		expect(claims({ current: { ...WEEK, trips: 109 }, last: { ...LAST, paid: true } })).toEqual([["2026-12-07", true]]);
		expect(claims({ current: { ...WEEK, mine: 9 }, last: null })).toEqual([["2026-12-07", true]]);
	});

	it("says how far the server and the member are", () => {
		const owned = textOf(questScreen(view({ tab: "goal", goal: GOAL_STATUS }, { cosmetics: ["team_player"] }), OWNER));
		expect(owned).toContain("1,000 mesos");
		expect(owned).not.toContain("Team Player");
		const shown = textOf(questScreen(view({ tab: "goal", goal: GOAL_STATUS }), OWNER));
		expect(shown).toContain("120 of 110 trips");
		expect(shown).toContain("14, enough for a share");
		const early = { current: { ...WEEK, mine: 4 }, last: null };
		expect(textOf(questScreen(view({ tab: "goal", goal: early }), OWNER))).toContain("4 of the 10 you need");
	});

	it("shows the first steps with the next one marked, and leaves their tab out once all are paid", () => {
		const some = questScreen(view({ tab: "first" }, { firstSteps: ["daily"] }), OWNER);
		expect(textOf(some)).toContain("**1 of 8** done");
		expect(textOf(some)).toContain("**Work a shift**");
		expect(button(some, "First steps")).toHaveLength(1);

		const all = { firstSteps: ["daily", "shift", "job", "fish", "sell", "quest", "bank", "career"] };
		expect(button(questScreen(view({}, all), OWNER), "First steps")).toHaveLength(0);
		expect(textOf(questScreen(view({ tab: "first" }, all), OWNER))).toContain("All done.");
	});
});
