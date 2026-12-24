import { DAY_MS, HOUR_MS, MINUTE_MS } from "@config/constants";
import { parseCustomId } from "@core/button";
import { Economy } from "@database/models/economy.schema";
import { type AccountLook } from "@database/repositories/economyRepository";
import { payoutHour } from "@lib/economy/passiveIncome.util";
import { cooldownsCard, cooldownStates, serverEconomyCard, statsCard } from "@lib/economy/statsCard.util";
import { idsOf, textOf } from "@tests/helpers/containers";

const NOW = Date.parse("2026-12-24T12:20:00.000Z");
const OWNER = "100000000000000001";
const TUNING = { paceRate: 100, passiveRate: 100, petStrength: 100, robbing: true } as const;
const fresh = new Date(NOW - MINUTE_MS);

function look(over: Partial<AccountLook> = {}): AccountLook {
	const blank = new Economy({ guildId: "9", userId: OWNER }).toObject<AccountLook>();
	return { ...blank, opened: true, createdAt: new Date(NOW - 30 * DAY_MS), ...over };
}

const dragon = (lastFed: Date): AccountLook["pet"] => ({
	petId: "dragon",
	name: "Ember",
	type: "dragon",
	emoji: "🐉",
	happiness: 100,
	hunger: 100,
	purchasedAt: fresh,
	lastFed,
	lastWalked: fresh,
});

const stats = (over: Partial<AccountLook> = {}, own = true) =>
	statsCard(
		{ account: look(over), username: "alice", avatarUrl: "https://cdn/a.png", own, tuning: TUNING, now: NOW },
		OWNER,
	);

const rich: Partial<AccountLook> = {
	wallet: 1_000,
	bank: 9_000,
	job: "Programmer",
	jobLevel: 3,
	worked: 34,
	dailyStreak: 1,
	house: { houseId: "mansion", name: "Mansion", emoji: "🏰", value: 5_000, purchasedAt: fresh },
	pet: dragon(fresh),
	robberySuccess: 3,
	robberyFailed: 2,
	incomeHour: payoutHour(NOW),
	lastActive: fresh,
};

describe("/economy stats", () => {
	it("leads with the net worth, the house included, and groups the rest", () => {
		const text = textOf(stats(rich));

		expect(text).toContain("**Net worth 15,000 mesos**");
		expect(text).toContain("**Job** Programmer · level 3 · 34 shifts");
		expect(text).toContain("**Daily streak** 1 day");
		expect(text).toMatch(/\*\*Income\*\* [\d,]+ mesos an hour · [\d,]+ mesos a day/);
		expect(text).toContain("Next payout <t:");
		expect(text).toMatch(/\*\*Pet\*\* 🐉 Ember · \w+ · \+\d+% pay/);
		expect(text).toContain("**Robberies** 3 won, 2 lost");
		expect(text).toContain("Account opened <t:");
	});

	/** The old card had fourteen fields, most of them "None" or "Empty" for anybody new. */
	it("has no row for anything they do not have", () => {
		const text = textOf(stats({ wallet: 500 }));

		expect(text).not.toMatch(/None|Empty|Unemployed|No pet|### /);
		expect(text).not.toContain("Heists");
	});

	/** Income lands for a day after the owner last played, so an abandoned account stops minting mesos. */
	it("says when income is paused, and when a neglected pet pays nothing", () => {
		expect(textOf(stats({ ...rich, lastActive: new Date(NOW - 25 * HOUR_MS) }))).toContain("-# Paused.");

		const neglected = textOf(stats({ pet: dragon(new Date(NOW - 30 * DAY_MS)), lastActive: fresh }));
		expect(neglected).toContain("Ember pays no allowance while starving. Feed and walk it");
		expect(neglected).not.toContain("**Income**");
	});

	it("shows somebody else without buttons, advice or payout times", () => {
		const other = stats({ ...rich, pet: dragon(new Date(NOW - 30 * DAY_MS)) }, false);

		expect(idsOf(other)).toEqual([]);
		expect(textOf(other)).toContain("**Net worth 15,000 mesos**");
		expect(textOf(other)).not.toMatch(/payout|Feed and walk/);
	});

	it("starts somebody new off with their daily, and says nothing of the kind about somebody else", () => {
		const unopened = { opened: false, createdAt: undefined as unknown as Date };
		const own = stats(unopened);

		expect(textOf(own)).toContain("**Net worth 0 mesos**");
		expect(textOf(own)).toContain("New here?");
		expect(idsOf(own)).toEqual([`balance:daily:${OWNER}`, `ecostats:cooldowns:${OWNER}`]);
		expect(textOf(stats(unopened, false))).not.toMatch(/New here|Account opened/);
	});

	it("puts the owner last in every button, which is how the router knows whose it is", () => {
		for (const id of idsOf(stats({ opened: false }))) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
	});
});

describe("/economy cooldowns", () => {
	const rod = { itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 1, purchasedAt: fresh };
	const keys = (over: Partial<AccountLook>, tuning: Parameters<typeof cooldownStates>[1] = TUNING) =>
		cooldownStates(look(over), tuning, NOW).map((state) => state.key);

	it("lists what is ready first, then the soonest", () => {
		const order = keys({ lastDaily: fresh, lastWorked: fresh, lastBegged: fresh });

		expect(order).toEqual(["scout", "rob", "heist", "beg", "work", "daily"]);
	});

	it("leaves out robbing where it is off, and what they have no tool for", () => {
		expect(keys({}, { ...TUNING, robbing: false })).not.toContain("rob");
		expect(keys({})).not.toContain("fish");
		expect(keys({ inventory: [rod] })).toContain("fish");
		expect(textOf(cooldownsCard({ account: look({ inventory: [rod] }), tuning: TUNING, now: NOW }, OWNER))).toContain(
			"Hunting needs a rifle, from the `/shop`.",
		);
	});

	it("counts what is ready, names its command, and leads back to the stats", () => {
		const card = cooldownsCard({ account: look({ lastWorked: fresh }), tuning: TUNING, now: NOW }, OWNER);

		expect(textOf(card)).toContain("**5** things are ready now.");
		expect(textOf(card)).toContain("**Daily reward** · `/daily`");
		expect(textOf(card)).toMatch(/\*\*Work\*\* · <t:\d+:R>/);
		expect(idsOf(card)).toEqual([`ecostats:stats:${OWNER}`]);
	});
});

describe("/economy server", () => {
	it("leads with the total, and pings nobody it names", () => {
		const card = serverEconomyCard(
			{ name: "Mango", iconUrl: null },
			{ accounts: 4, wallet: 1_000, bank: 3_000, richest: { userId: OWNER, wallet: 0, bank: 3_000 } },
		);

		expect(textOf(card)).toContain("**4,000 mesos in circulation**");
		expect(textOf(card)).toContain("1,000 mesos each on average");
		expect(textOf(card)).toContain(`<@${OWNER}> with 3,000 mesos`);
		expect(card).toMatchObject({ allowedMentions: { parse: [] } });
	});

	it("shows how much Mango is holding, and nothing while he holds nothing", () => {
		const totals = { accounts: 1, wallet: 100, bank: 0, richest: null };
		const shown = (stash: number) => textOf(serverEconomyCard({ name: "Mango", iconUrl: null }, { ...totals, stash }));

		expect(shown(12_500)).toContain("**Mango's Stash** 12,500 mesos");
		expect(shown(0)).not.toContain("Stash");
	});

	it("says where to start in a server nobody has earned in", () => {
		const card = serverEconomyCard(
			{ name: "Mango", iconUrl: null },
			{ accounts: 0, wallet: 0, bank: 0, richest: null },
		);

		expect(textOf(card)).toContain("Nobody has earned anything here yet");
		expect(textOf(card)).not.toContain("NaN");
	});
});
