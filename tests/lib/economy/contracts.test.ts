import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { CONTRACT, DAY_MS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { ActivityDay } from "@database/models/economyDay.schema";
import { TownContractEntry } from "@database/models/townContract.schema";
import {
	closeAccount,
	countOwnContract,
	findAccount,
	getOrCreateAccount,
} from "@database/repositories/economyRepository";
import { purgeGuild } from "@database/repositories/guildRepository";
import { type ContractCount, getContract } from "@database/repositories/townContractRepository";
import { claimContract, type ContractStatus, contributeTo, readContracts } from "@lib/economy/contractActions.util";
import {
	contractHistory,
	contractOwed,
	contractReward,
	CONTRACTS,
	contractTurn,
	isExpert,
	limitOf,
	partSize,
	peoplePaidFor,
} from "@lib/economy/contracts.util";
import { type Deed } from "@lib/economy/quests.util";
import { questScreen } from "@lib/economy/questScreen.util";
import { JOBS } from "@lib/economy/shop.util";

const GUILD = "900000000000000008";
const NOW = Date.UTC(2026, 11, 8, 12);
const people = Array.from({ length: 5 }, (_, index) => `30000000000000000${String(index)}`);
const [ALICE = ""] = people;

describe("which contract is on", () => {
	it("lasts three days, then hands over to the next, all day long", () => {
		const { turn, endsAt, kind } = contractTurn(NOW);
		const opens = Date.parse(turn);
		expect(endsAt - opens).toBe(3 * DAY_MS);
		expect(contractTurn(opens)).toEqual(contractTurn(endsAt - 1));
		expect(contractTurn(endsAt).before).toBe(turn);
		expect(contractTurn(endsAt).kind).not.toBe(kind);
		const seen = new Set(CONTRACTS.map((_, index) => contractTurn(NOW + index * 3 * DAY_MS).kind.id));
		expect(seen.size).toBe(CONTRACTS.length);
	});

	it("names jobs that can really be taken, and three parts each", () => {
		for (const { jobs, parts } of CONTRACTS) {
			expect(new Set(parts).size).toBe(3);
			for (const id of jobs) expect(JOBS.find((job) => job.id === id)?.retired).toBeUndefined();
		}
	});

	it("asks for 60% of a usual three days, in fours, and never for less than a small server can do", () => {
		expect(partSize("fish", 0)).toBe(12);
		expect(partSize("fish", 14 * 20)).toBe(36);
		expect(partSize("hunt", 14)).toBe(8);
		for (let done = 0; done < 3_000; done += 7) {
			const size = partSize("work", done);
			expect(size % 4).toBe(0);
			expect(limitOf(size) * 4).toBe(size);
		}
		expect(contractHistory("2026-12-15")).toHaveLength(14);
		expect(contractHistory("2026-12-15")[0]).toBe("2026-12-14");
	});

	it("counts double for 25 shifts in one of its two jobs, and for no other", () => {
		const kind = { jobs: ["ranger", "programmer"] as const };
		expect(isExpert({ ranger: 25 }, kind)).toBe(true);
		expect(isExpert({ ranger: 24, doctor: 90 }, kind)).toBe(false);
		expect(isExpert(undefined, kind)).toBe(false);
	});
});

describe("the contract on the server goal tab", () => {
	const account = { achievements: [], wallet: 0, bank: 0, house: null, businesses: [] } as never;
	const shown = (contract: ContractStatus): string =>
		JSON.stringify(questScreen({ account, tab: "goal", questRate: 100, now: NOW, contract }, ALICE));
	const { turn, kind } = contractTurn(NOW);
	const count = (filled: boolean): ContractCount => ({
		turn,
		kind: kind.id,
		targets: Object.fromEntries(kind.parts.map((part) => [part, 12])),
		totals: Object.fromEntries(kind.parts.map((part) => [part, filled ? 15 : 4])),
		helpers: 6,
		filled,
	});
	const mine = (actions: number, paidFor = 0) => ({ turn, parts: { work: 3 }, actions, paidFor });

	it("shows totals, a member's own part and nothing about anybody else", () => {
		const screen = shown({ current: { ...count(false), mine: mine(3) }, last: null });
		expect(screen).toContain(kind.name);
		expect(screen).toContain("4 of 12");
		expect(screen).toContain("Yours: 3 of the 3");
	});

	it("never shows a part as fuller than full", () => {
		expect(shown({ current: { ...count(true), mine: null }, last: null })).toContain("12 of 12");
	});

	it("says why none is open", () => {
		expect(shown({ current: null, last: null })).toContain("at least 4 people");
	});

	it("owes a share once it is done, to somebody who helped three times", () => {
		const owed = (filled: boolean, actions: number, paidFor = 0, helpers = 6): number =>
			contractOwed({ filled, helpers, mine: mine(actions, paidFor) });
		expect(owed(true, 3)).toBe(6 * CONTRACT.perPerson);
		expect([owed(false, 3), owed(true, 2), owed(true, 9, 6)]).toEqual([0, 0, 0]);
		expect(contractOwed({ filled: true, mine: null, helpers: 6 })).toBe(0);
	});

	it("grows with everybody who helps, up to a cap, and owes only the difference after a claim", () => {
		expect([0, 4, 9, 15, 400].map(peoplePaidFor)).toEqual([4, 4, 9, 15, 15]);
		expect(contractReward(400)).toBe(7_500);
		expect(contractOwed({ filled: true, helpers: 9, mine: mine(3, 6) })).toBe(3 * CONTRACT.perPerson);
		expect(contractOwed({ filled: true, helpers: 40, mine: mine(3, 15) })).toBe(0);
	});

	it("shows how many helped, and offers the rest of a share that grew", () => {
		expect(shown({ current: { ...count(false), mine: mine(3) }, last: null })).toContain("6 people have helped");
		const grown = shown({ current: { ...count(true), mine: mine(3, 4) }, last: null });
		expect(grown).toContain("1,000 mesos more");
		expect(shown({ current: { ...count(true), mine: mine(3, 6) }, last: null })).toContain("Claimed");
	});

	it("says what to do without quoting anybody", () => {
		for (const { what } of CONTRACTS) expect(what).toMatch(/^[A-Z][^"“”:]* together to [^"“”:]*\.$/);
	});
});

describeWithMongo("a town contract", () => {
	const { turn, kind, endsAt } = contractTurn(NOW);
	const account = async (id: string): Promise<EconomyAccount> => (await findAccount(GUILD, id))!;
	const deeds = kind.parts as readonly Deed[];
	const help = async (id: string, deed: Deed, times = 1, now = NOW) => {
		const who = await account(id);
		return Promise.all(Array.from({ length: times }, () => contributeTo(who, deed, now)));
	};

	beforeEach(async () => {
		for (const id of people) {
			await getOrCreateAccount(GUILD, id);
			await setAccount(GUILD, id, { lastActive: new Date(NOW - DAY_MS) });
		}
	});

	it("does not open until four people have played, and counts nothing before that", async () => {
		await Promise.all(people.slice(3).map((id) => setAccount(GUILD, id, { lastActive: new Date(NOW - 15 * DAY_MS) })));
		expect(await help(ALICE, deeds[0]!)).toEqual([null]);
		expect(await getContract(GUILD, turn)).toBeNull();
		expect((await readContracts(GUILD, await account(ALICE), NOW)).current).toBeNull();
	});

	it("takes its size from the days before, whoever opens it, and keeps it", async () => {
		const [day = ""] = contractHistory(turn);
		await ActivityDay.create({
			_id: `${GUILD}:${day}`,
			guildId: GUILD,
			day,
			mark: "x",
			activities: { shifts: 280, fishing: 280, hunting: 280, scouting: 280, quests: 280 },
		});
		await Promise.all(people.map((id) => help(id, deeds[0]!)));
		expect(await TownContractEntry.countDocuments({ guildId: GUILD })).toBe(1);
		expect((await getContract(GUILD, turn))?.targets[deeds[0]!]).toBe(36);
	});

	it("stops one person at a quarter of a part, however many presses land together", async () => {
		const news = await help(ALICE, deeds[0]!, 30);
		const contract = (await getContract(GUILD, turn))!;
		const limit = limitOf(contract.targets[deeds[0]!]!);
		expect(news.filter((entry) => entry !== null)).toHaveLength(limit);
		expect(contract.totals[deeds[0]!]).toBe(limit);
		expect((await account(ALICE)).contract).toMatchObject({ actions: limit, parts: { [deeds[0]!]: limit } });
	});

	it("counts double for somebody who knows the job, up to the same quarter, as one action each", async () => {
		const at = { turn, part: "fish" };
		expect(await countOwnContract(GUILD, ALICE, at, 2, 3)).toEqual({ amount: 2, actions: 1 });
		expect(await countOwnContract(GUILD, ALICE, at, 2, 3)).toEqual({ amount: 1, actions: 2 });
		expect(await countOwnContract(GUILD, ALICE, at, 2, 3)).toEqual({ amount: 0, actions: 0 });
		expect((await account(ALICE)).contract).toMatchObject({ actions: 2, parts: { fish: 3 } });
	});

	it("is filled once by four people and never by three, and pays each of them once", async () => {
		for (const deed of deeds) for (const id of people.slice(0, 3)) await help(id, deed, 20);
		expect((await getContract(GUILD, turn))?.filled).toBe(false);
		await expect(claimContract(GUILD, ALICE, turn, NOW)).rejects.toThrow(/not finished/);

		const last = people[3]!;
		const news = [];
		for (const deed of deeds) news.push(...(await help(last, deed, 20)));
		expect(news.filter((entry) => entry?.filled !== undefined)).toHaveLength(1);

		const { wallet } = await account(ALICE);
		const presses = await Promise.allSettled(Array.from({ length: 8 }, () => claimContract(GUILD, ALICE, turn, NOW)));
		expect(presses.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
		expect(await account(ALICE)).toMatchObject({ wallet: wallet + contractReward(4), bait: CONTRACT.bait });
		await expect(claimContract(GUILD, people[4]!, turn, NOW)).rejects.toThrow(/fewer than 3/);
	});

	it("pays the difference once when somebody else joins in after the claim", async () => {
		for (const deed of deeds) for (const id of people.slice(0, 4)) await help(id, deed, 20);
		await claimContract(GUILD, ALICE, turn, NOW);
		await expect(claimContract(GUILD, ALICE, turn, NOW)).rejects.toThrow(/already/);
		const { wallet } = await account(ALICE);

		await help(people[4]!, deeds[0]!, 20);
		expect((await getContract(GUILD, turn))?.helpers).toBe(5);
		const presses = await Promise.allSettled(Array.from({ length: 8 }, () => claimContract(GUILD, ALICE, turn, NOW)));
		expect(presses.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
		expect(await account(ALICE)).toMatchObject({ wallet: wallet + CONTRACT.perPerson, bait: CONTRACT.bait });
	});

	it("counts nobody as a helper twice, or before their third time", async () => {
		await help(ALICE, deeds[0]!, 2);
		expect((await getContract(GUILD, turn))?.helpers).toBe(0);
		await Promise.all(deeds.map((deed) => help(ALICE, deed, 10)));
		expect((await getContract(GUILD, turn))?.helpers).toBe(1);
	});

	it("keeps a reward through the next contract, and no longer", async () => {
		for (const deed of deeds) for (const id of people.slice(0, 4)) await help(id, deed, 20);
		const next = contractTurn(endsAt).kind.parts[0] as Deed;
		await help(ALICE, next, 1, endsAt);
		const status = await readContracts(GUILD, await account(ALICE), endsAt);
		expect(status.last).toMatchObject({ turn, filled: true });
		await claimContract(GUILD, ALICE, turn, endsAt);
		await expect(claimContract(GUILD, people[1]!, turn, endsAt + 3 * DAY_MS)).rejects.toThrow(/too old/);
	});

	it("does not start a new quarter for somebody who closes their account and comes back", async () => {
		await help(ALICE, deeds[0]!, 20);
		expect(await closeAccount(await account(ALICE))).toBe(true);
		await getOrCreateAccount(GUILD, ALICE);
		expect(await help(ALICE, deeds[0]!)).toEqual([null]);
	});

	it("names nobody on the server's side, and goes with the server", async () => {
		await help(ALICE, deeds[0]!);
		expect(JSON.stringify(await TownContractEntry.findOne({ guildId: GUILD }).lean())).not.toContain(ALICE);
		await purgeGuild(GUILD);
		expect(await getContract(GUILD, turn)).toBeNull();
	});
});
