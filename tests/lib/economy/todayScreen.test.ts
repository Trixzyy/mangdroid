import { parseCustomId } from "@core/button";
import { Economy, type EconomyAccount } from "@database/models/economy.schema";
import { contractTurn } from "@lib/economy/contracts.util";
import { FIRST_STEPS } from "@lib/economy/firstSteps.util";
import { questDay } from "@lib/economy/quests.util";
import { closestAchievement, TODAY_RUNS, todayScreen, type TodayView } from "@lib/economy/todayScreen.util";
import { DEFAULT_TUNING } from "@testify/shared";
import { idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const NOW = Date.UTC(2027, 0, 4, 12);
const fresh = new Date(NOW - 1_000);
const rod = { itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 1, purchasedAt: fresh };
const quests = {
	day: questDay(NOW),
	ids: ["work_2", "daily", "scout_2"],
	progress: { work: 1, daily: 1, scout: 2 },
	claimed: ["daily"],
	bonus: false,
};

function screen(over: Partial<EconomyAccount> = {}, view: Partial<TodayView> = {}) {
	const account = { ...new Economy({ guildId: "9", userId: OWNER }).toObject<EconomyAccount>(), quests, ...over };
	return todayScreen(
		{ account, opened: true, contract: { current: null, last: null }, tuning: DEFAULT_TUNING, now: NOW, ...view },
		OWNER,
	);
}
const runs = (message: ReturnType<typeof screen>) =>
	idsOf(message)
		.map(parseCustomId)
		.filter(({ action }) => action === "run")
		.map(({ args }) => args[0]);

describe("/economy today", () => {
	it("has a button for what is ready, a time for what is not, and only a name for what needs more than a press", () => {
		const message = screen({ lastWorked: fresh });
		expect(runs(message)).toEqual(["daily", "scout", "beg"]);
		expect(textOf(message)).toMatch(/Work <t:\d+:R>/);
		expect(textOf(message)).toContain("**3 things are ready for you.** You can also use `/rob` or `/heist`.");
	});

	it("offers no button for fishing or hunting without the tool, and says what is missing", () => {
		expect(runs(screen())).not.toContain("fish");
		expect(textOf(screen())).toContain("Fishing needs a rod and hunting needs a rifle, from the `/shop`.");
		expect(runs(screen({ inventory: [rod] }))).toContain("fish");
		expect(textOf(screen({ inventory: [rod] }))).toContain("Hunting needs a rifle, from the `/shop`.");
	});

	it("says so when nothing is ready", () => {
		const all = { lastDaily: fresh, lastWorked: fresh, lastScouted: fresh, lastBegged: fresh, lastHeist: fresh };
		const message = screen(all, { tuning: { ...DEFAULT_TUNING, robbing: false } });
		expect(runs(message)).toEqual([]);
		expect(textOf(message)).toContain("**Nothing is ready yet.**");
	});

	it("shows how far each of today's quests is", () => {
		const text = textOf(screen());
		expect(text).toContain("Work 2 shifts · 1 of 2");
		expect(text).toContain("Collect your daily · claimed");
		expect(text).toContain("Go scouting twice · **ready to claim**");
	});

	it("adds the parts of the town contract without letting one part make up for another", () => {
		const { turn, kind } = contractTurn(NOW);
		const [first, second] = kind.parts;
		const current = {
			turn,
			kind: kind.id,
			targets: { [first!]: 100, [second!]: 100 },
			totals: { [first!]: 500 },
			filled: false,
			mine: null,
		} as never;
		const message = screen({}, { contract: { current, last: null } });
		expect(textOf(message)).toContain(kind.name);
		expect(textOf(message)).toContain("**50%** done together.");
		expect(idsOf(message)).toContain(`quests:tab:goal:${OWNER}`);
		expect(textOf(screen())).not.toContain("Town contract");
	});

	it("aims for the next first step, then for the achievement they are closest to", () => {
		expect(textOf(screen())).toContain("Claim your daily** with `/daily`");
		const firstSteps = FIRST_STEPS.map(({ id }) => id);
		expect(textOf(screen({ firstSteps }))).not.toContain("Nearly there");
		expect(textOf(screen({ firstSteps, worked: 9 }))).toContain("Nearly there");
	});

	it("passes over an achievement already earned or not begun", () => {
		const base = new Economy({ guildId: "9", userId: OWNER }).toObject<EconomyAccount>();
		expect(closestAchievement(base)).toBeUndefined();
		const first = closestAchievement({ ...base, worked: 1 });
		expect(first?.goal.stat).toBe("worked");
		const next = closestAchievement({ ...base, worked: 1, achievements: [{ id: first!.goal.id, at: fresh }] });
		expect(next?.goal.id).not.toBe(first?.goal.id);
	});

	it("shows somebody with no account where to start", () => {
		expect(textOf(screen({}, { opened: false }))).toContain("New here?");
		expect(textOf(screen())).not.toContain("New here?");
	});

	it("fits in one message and puts the owner last in every button", () => {
		const message = screen({ inventory: [rod, { ...rod, itemId: "hunting_rifle" }] });
		expect(runs(message)).toHaveLength(Object.keys(TODAY_RUNS).length);
		for (const id of idsOf(message)) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
	});
});
