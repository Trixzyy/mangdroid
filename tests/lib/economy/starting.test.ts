import { DAY_MS } from "@config/constants";
import { Economy } from "@database/models/economy.schema";
import { type AccountLook } from "@database/repositories/economyRepository";
import { balancePanel } from "@lib/economy/balancePanel.util";
import { inventoryScreen } from "@lib/economy/inventoryScreen.util";
import { amountPanel } from "@lib/economy/moneyPanel.util";
import { balancesOf, shopScreen } from "@lib/economy/shopScreen.util";
import { newOpeningTitles } from "@lib/economy/starting.util";
import { idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const look = (opened: boolean): AccountLook => ({
	...new Economy({ guildId: "9", userId: OWNER }).toObject<AccountLook>(),
	opened,
});

const SCREENS: Record<string, (account: AccountLook) => string> = {
	balance: ({ opened }) =>
		textOf(balancePanel({ wallet: 0, bank: 0, username: "a", avatarUrl: "https://a", own: true, opened }, OWNER)),
	shop: (account) => textOf(shopScreen({ section: "items" }, balancesOf(account), OWNER)),
	inventory: (account) => textOf(inventoryScreen(account, "a", OWNER)),
	bank: (account) => textOf(amountPanel("dep", account, OWNER)),
};

describe("a screen for somebody with no account here yet", () => {
	it.each(Object.keys(SCREENS))("says once on %s where to start, and only until they have", (name) => {
		expect(SCREENS[name]!(look(false)).match(/New here\?/g)).toHaveLength(1);
		expect(SCREENS[name]!(look(true))).not.toContain("New here?");
	});

	it("does not tell the reader to start when they are looking at somebody else", () => {
		const view = { wallet: 0, bank: 0, username: "b", avatarUrl: "https://b", own: false, opened: false };

		expect(textOf(balancePanel(view, OWNER))).not.toContain("New here?");
		expect(textOf(inventoryScreen(look(false), "b", OWNER, 0, undefined, false))).not.toContain("New here?");
	});
});

describe("the week after everybody started again", () => {
	const won = { wallet: 0, bank: 0, username: "a", avatarUrl: "https://a", own: true };
	const now = Date.now();
	const account = { cosmetics: ["old_money", "leaf", "day_one"], title: null, createdAt: new Date(now) };

	it("welcomes back whoever was here before, and names both titles", () => {
		const text = textOf(balancePanel({ ...won, opened: false, openingTitles: ["old_money", "day_one"] }, OWNER));
		expect(text).toContain("Welcome back.");
		expect(text).toContain("the titles **Old Money** and **Day One** are yours");
		expect(text).not.toContain("New here?");
	});

	it("does not welcome back somebody who was never here", () => {
		const text = textOf(balancePanel({ ...won, opened: false, openingTitles: ["day_one"] }, OWNER));
		expect(text).not.toContain("Welcome back.");
		expect(text).toContain("the title **Day One** is yours");
	});

	it("offers each title with a button, and only on their own balance", () => {
		const openingTitles = newOpeningTitles(account, now);
		const panel = balancePanel({ ...won, opened: true, openingTitles }, OWNER);
		expect(idsOf(panel)).toEqual(
			expect.arrayContaining([`shop:put-on:old_money:${OWNER}`, `shop:put-on:day_one:${OWNER}`]),
		);
		expect(textOf(balancePanel({ ...won, own: false, openingTitles }, OWNER))).not.toContain("Day One");
	});

	it("offers the titles kept from before too, in one row", () => {
		const cosmetics = ["old_money", "day_one", "team_player", "stash_finder"];
		const openingTitles = newOpeningTitles({ ...account, cosmetics }, now);
		const panel = balancePanel({ ...won, opened: true, openingTitles }, OWNER);
		expect(textOf(panel)).toContain("**Old Money**, **Day One**, **Team Player** and **Stash Finder** are yours");
		expect(idsOf(panel)).toEqual(expect.arrayContaining(cosmetics.map((id) => `shop:put-on:${id}:${OWNER}`)));
	});

	it("stops once they wear any title, or after a week", () => {
		expect(newOpeningTitles(account, now)).toEqual(["old_money", "day_one"]);
		expect(newOpeningTitles({ ...account, title: "leaf" }, now)).toEqual([]);
		expect(newOpeningTitles(account, now + 7 * DAY_MS)).toEqual([]);
	});
});
