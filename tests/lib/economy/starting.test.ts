import { Economy } from "@database/models/economy.schema";
import { type AccountLook } from "@database/repositories/economyRepository";
import { balancePanel } from "@lib/economy/balancePanel.util";
import { inventoryScreen } from "@lib/economy/inventoryScreen.util";
import { amountPanel } from "@lib/economy/moneyPanel.util";
import { balancesOf, shopScreen } from "@lib/economy/shopScreen.util";
import { textOf } from "@tests/helpers/containers";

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
