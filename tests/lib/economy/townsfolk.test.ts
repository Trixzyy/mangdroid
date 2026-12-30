import { CONTRACTS } from "@lib/economy/contracts.util";
import { QUEST_POOL } from "@lib/economy/quests.util";
import { askerOf, CONTRACT_ASKERS, contractAsker, ERRANDS } from "@lib/economy/townsfolk.util";

describe("the people in town", () => {
	it("ask for every quest and every contract there is, and for nothing else", () => {
		expect(Object.keys(ERRANDS).sort()).toEqual(QUEST_POOL.map(({ id }) => id).sort());
		expect(Object.keys(CONTRACT_ASKERS).sort()).toEqual(CONTRACTS.map(({ id }) => id).sort());
		for (const contract of CONTRACTS) expect(contractAsker(contract)).toBeDefined();
	});

	it("say the same thing all day, and something else the next", () => {
		const quest = { id: "fish_3" };
		expect(askerOf(quest, "2027-01-04")).toEqual(askerOf(quest, "2027-01-04"));
		expect(askerOf(quest, "2027-01-05")?.why).not.toBe(askerOf(quest, "2027-01-04")?.why);
		expect(askerOf(quest, "2027-01-04")?.who).toBe("Marla, the baker");
	});

	it("say nothing for a quest that is gone, rather than failing on an account that still holds it", () => {
		expect(askerOf({ id: "retired" }, "2027-01-04")).toBeUndefined();
	});

	it("keep their lines short enough to read on a phone", () => {
		for (const { asks, thanks } of Object.values(ERRANDS)) {
			for (const line of [...asks, thanks]) expect(line.length).toBeLessThanOrEqual(100);
		}
	});
});
