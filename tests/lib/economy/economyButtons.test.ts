import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import reset from "@buttons/reset";
import shop from "@buttons/shop";
import { UserFacingError } from "@core/errors";
import { createMockClient, createMockGuild, USER_ID } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	requireAccount: jest.fn(),
	findAccount: jest.fn(() => Promise.resolve({ wallet: 1_000, lastHeist: null })),
	debitWallet: jest.fn(() => Promise.resolve({ wallet: 0 })),
	adjustWallet: jest.fn(() => Promise.resolve({ wallet: 0 })),
	fillSlot: jest.fn(() => Promise.resolve(false)),
	emptySlot: jest.fn(() => Promise.resolve(false)),
	addBusiness: jest.fn(() => Promise.resolve(false)),
	removeBusiness: jest.fn(() => Promise.resolve(true)),
	addInventoryItem: jest.fn(),
	setFields: jest.fn(),
	setCooldown: jest.fn(() => Promise.resolve()),
	incrementCounters: jest.fn(() => Promise.resolve()),
	resetGuild: jest.fn(() => Promise.resolve(3)),
}));
jest.mock("@database/repositories/levelRepository", () => ({ resetGuildLevels: jest.fn(() => Promise.resolve(3)) }));
jest.mock("@lib/economy/shopRoles.util", () => ({
	...jest.requireActual<object>("@lib/economy/shopRoles.util"),
	rolesForSale: jest.fn(() => Promise.resolve([])),
}));

const repository = jest.requireMock("@database/repositories/economyRepository");

const GUILD = "400000000000000004";
const ACCOUNT = {
	guildId: GUILD,
	userId: USER_ID,
	wallet: 10_000_000,
	bank: 0,
	job: "Unemployed",
	inventory: [],
	businesses: [],
	house: null,
	pet: null,
};

function pressed(overrides: object = {}) {
	return {
		guild: createMockGuild(),
		guildId: GUILD,
		user: { id: USER_ID },
		memberPermissions: new PermissionsBitField([PermissionFlagsBits.Administrator]),
		isStringSelectMenu: () => false,
		isButton: () => true,
		update: jest.fn(() => Promise.resolve()),
		followUp: jest.fn(() => Promise.resolve()),
		...overrides,
	};
}

function shopPress(action: string, section: string, selectedId: string): Promise<void> {
	return shop.run(pressed() as never, {
		client: createMockClient(),
		action,
		args: [section, "-", selectedId, "0", "-", USER_ID],
	});
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("the shop", () => {
	/** A second purchase landing first meant this one was charged for something it never got. */
	it("gives the price back when the slot was filled or the business bought while the purchase was on its way", async () => {
		repository.requireAccount.mockResolvedValue(ACCOUNT);
		const buys: [section: string, id: string][] = [
			["houses", "small_apartment"],
			["businesses", "coffee_shop"],
			["pets", "hamster"],
		];

		const kept: string[] = [];
		for (const [section, id] of buys) {
			await expect(shopPress("buy", section, id)).rejects.toBeInstanceOf(UserFacingError);
			const [, , charged] = repository.debitWallet.mock.calls[0] ?? [];
			const [, , refunded] = repository.adjustWallet.mock.calls[0] ?? [];
			if (charged === undefined || refunded !== charged) kept.push(section);
			jest.clearAllMocks();
		}

		expect(kept).toEqual([]);
	});

	/** Pressing Sell twice paid the half price back twice for one house. */
	it("refunds a house only for the press that sold it", async () => {
		repository.requireAccount.mockResolvedValue({
			...ACCOUNT,
			house: {
				houseId: "small_apartment",
				name: "Small apartment",
				emoji: "🏠",
				value: 1_000,
				purchasedAt: new Date(),
			},
		});

		await expect(shopPress("sell-yes", "houses", "small_apartment")).rejects.toBeInstanceOf(UserFacingError);

		expect(repository.emptySlot).toHaveBeenCalledWith(GUILD, USER_ID, "house", "small_apartment");
		expect(repository.adjustWallet).not.toHaveBeenCalled();
	});

	/** A property bought before the rebalance sells back whole for a month, so nobody loses out to the new prices. */
	it("sells a business back at 60%, or whole when it was bought before the account was converted", async () => {
		const day = 86_400_000;
		const owned = (purchasedAt: Date, convertedAt: Date | null) => ({
			...ACCOUNT,
			convertedAt,
			businesses: [{ businessId: "coffee_shop", name: "Coffee shop", emoji: "☕", purchasedAt }],
		});

		repository.requireAccount.mockResolvedValue(owned(new Date(), null));
		await shopPress("sell-yes", "businesses", "coffee_shop").catch(() => undefined);
		const [, , newer] = repository.adjustWallet.mock.calls[0] ?? [];

		jest.clearAllMocks();
		repository.requireAccount.mockResolvedValue(owned(new Date(Date.now() - 3 * day), new Date(Date.now() - day)));
		await shopPress("sell-yes", "businesses", "coffee_shop").catch(() => undefined);
		const [, , older] = repository.adjustWallet.mock.calls[0] ?? [];

		expect(repository.removeBusiness).toHaveBeenCalledWith(GUILD, USER_ID, "coffee_shop");
		expect(newer).toBe(older * 0.6);
	});
});

/** Wiping every account in a server is asked of Administrator on the press too, not only when the warning was drawn. */
it("wipes nothing for somebody who is no longer an administrator", async () => {
	const demoted = pressed({ memberPermissions: new PermissionsBitField([PermissionFlagsBits.ManageGuild]) });

	await expect(reset.run(demoted as never, { client: {} as never, action: "economy-yes", args: [] })).rejects.toThrow(
		UserFacingError,
	);
	expect(repository.resetGuild).not.toHaveBeenCalled();

	await reset.run(pressed() as never, { client: {} as never, action: "economy-yes", args: [] });
	expect(repository.resetGuild).toHaveBeenCalledTimes(1);
});
