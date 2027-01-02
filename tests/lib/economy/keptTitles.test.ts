import { titlesToKeep } from "@lib/economy/keptTitles.util";

const REACHED = { week: "2026-12-21", trips: 372, target: 100 };
const MISSED = { week: "2026-12-28", trips: 99, target: 100 };

const share = (week: string, trips: number) => ({ week, trips, paid: false });

describe("the titles a reset gives back", () => {
	const kept = (account: object) =>
		titlesToKeep([{ userId: "1", ...account }], [REACHED, MISSED]).map(({ title }) => title);

	it("keeps the ones somebody had for one moment, and none that was bought or belongs to a set", () => {
		expect(kept({ cosmetics: ["team_player", "stash_finder", "uninvited_guest", "big_spender", "day_one"] })).toEqual([
			"team_player",
			"stash_finder",
			"uninvited_guest",
		]);
		expect(kept({})).toEqual([]);
	});

	it("counts a share nobody claimed, from this week or the last, only where the goal was reached", () => {
		expect(kept({ goal: share(REACHED.week, 10) })).toEqual(["team_player"]);
		expect(kept({ goal: share(MISSED.week, 40), lastGoal: share(REACHED.week, 10) })).toEqual(["team_player"]);
		expect(kept({ goal: share(REACHED.week, 9) })).toEqual([]);
		expect(kept({ goal: share(MISSED.week, 40) })).toEqual([]);
	});

	it("counts the scouting trips that earn Stash Finder now", () => {
		expect(kept({ deeds: { scout: 50 } })).toEqual(["stash_finder"]);
		expect(kept({ deeds: { scout: 49 } })).toEqual([]);
	});
});
