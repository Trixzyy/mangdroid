import { MessageFlags, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import reset from "@buttons/reset";
import shop from "@buttons/shop";
import { UserFacingError } from "@core/errors";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { textOf } from "@tests/helpers/containers";
import { createMockClient, createMockGuild, USER_ID } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	lookAtAccount: jest.fn(),
	findAccount: jest.fn(() => Promise.resolve({ wallet: 1_000, lastHeist: null })),
	debitWallet: jest.fn(),
	adjustWallet: jest.fn(),
	fillSlot: jest.fn(() => Promise.resolve(false)),
	sellHouse: jest.fn(() => Promise.resolve(false)),
	addBusiness: jest.fn(() => Promise.resolve(false)),
	removeBusiness: jest.fn(() => Promise.resolve(true)),
	addInventoryItem: jest.fn(),
	setFields: jest.fn(),
	takeJob: jest.fn(() => Promise.resolve(true)),
	leaveJob: jest.fn(() => Promise.resolve()),
	getOrCreateAccount: jest.fn(() => Promise.resolve({})),
	buyCosmetic: jest.fn(() => Promise.resolve(true)),
	wearCosmetic: jest.fn(() => Promise.resolve()),
	setCooldown: jest.fn(() => Promise.resolve()),
	incrementCounters: jest.fn(() => Promise.resolve()),
	resetGuild: jest.fn(() => Promise.resolve(3)),
}));
jest.mock("@database/repositories/levelRepository", () => ({
	getLevelSettings: jest.fn(() => Promise.resolve(null)),
	resetGuildLevels: jest.fn(() => Promise.resolve(3)),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/tuningRepository", () => ({
	...jest.requireActual<object>("@database/repositories/tuningRepository"),
	getTuning: jest.fn(() => Promise.resolve({ ...jest.requireActual("@testify/shared").DEFAULT_TUNING })),
}));
jest.mock("@database/repositories/shopRoleRepository", () => ({ listShopRoles: jest.fn(() => Promise.resolve([])) }));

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
		deferUpdate: jest.fn(() => Promise.resolve()),
		editReply: jest.fn(() => Promise.resolve()),
		followUp: jest.fn(() => Promise.resolve()),
		...overrides,
	};
}

function shopPress(
	action: string,
	section: string,
	selectedId: string,
	price: number[] = [],
	interaction = pressed(),
): Promise<void> {
	return shop.run(interaction as never, {
		client: createMockClient(),
		action,
		args: [section, "-", selectedId, "0", "-", ...price.map(String), USER_ID],
	});
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("the shop", () => {
	/** The price was taken first and handed back on a refusal, so a restart in between kept it. */
	it("sends the price with the goods in one write, and moves no money of its own when that is refused", async () => {
		repository.lookAtAccount.mockResolvedValue(ACCOUNT);
		const buys: [section: string, id: string][] = [
			["houses", "small_apartment"],
			["businesses", "coffee_shop"],
			["pets", "hamster"],
		];

		for (const [section, id] of buys) {
			await expect(shopPress("buy", section, id)).rejects.toThrow("You were not charged.");
		}

		for (const write of [...repository.fillSlot.mock.calls, ...repository.addBusiness.mock.calls]) {
			expect(write.at(-1)).toBeGreaterThan(0);
		}
		expect(repository.debitWallet).not.toHaveBeenCalled();
		expect(repository.adjustWallet).not.toHaveBeenCalled();
	});

	it("takes five times the price for five, in the one write that hands them over", async () => {
		repository.lookAtAccount.mockResolvedValue(ACCOUNT);
		repository.addInventoryItem.mockResolvedValue(ACCOUNT);
		const interaction = pressed();

		await shopPress("buy-5", "items", "padlock", [1_000], interaction);

		expect(repository.addInventoryItem).toHaveBeenCalledTimes(1);
		expect(repository.addInventoryItem).toHaveBeenCalledWith(
			GUILD,
			USER_ID,
			expect.objectContaining({ itemId: "padlock", quantity: 5 }),
			undefined,
			5_000,
		);
		expect(JSON.stringify(interaction.update.mock.calls)).toContain("Bought **5**");
	});

	/** A bot update or an admin can move a price while the shop is open, and the press charged the new one unseen. */
	it("shows a price that changed since the button was drawn instead of charging it", async () => {
		repository.lookAtAccount.mockResolvedValue(ACCOUNT);
		const interaction = pressed();

		await shopPress("buy", "houses", "small_apartment", [1], interaction);

		expect(JSON.stringify(interaction.update.mock.calls)).toContain("The price was 1 meso when you opened the shop.");
		expect(repository.fillSlot).not.toHaveBeenCalled();
	});

	/** The confirmation named one house and sold whichever was owned by the time it was pressed. */
	it("sells only the house, and only for the price, that the confirmation showed", async () => {
		repository.lookAtAccount.mockResolvedValue({
			...ACCOUNT,
			house: {
				houseId: "small_apartment",
				name: "Small apartment",
				emoji: "🏠",
				value: 1_000,
				purchasedAt: new Date(),
			},
		});

		await expect(shopPress("sell-yes", "houses", "mansion", [600])).rejects.toThrow("no longer own");
		await expect(shopPress("sell-yes", "houses", "small_apartment", [1_000])).rejects.toThrow("now sells for");
		expect(repository.sellHouse).not.toHaveBeenCalled();
	});

	it("sells a title once it is for sale, and never one that has to be earned", async () => {
		repository.lookAtAccount.mockResolvedValue(ACCOUNT);
		await shopPress("buy", "titles", "fruit_picker");
		expect(repository.buyCosmetic).toHaveBeenCalledWith(
			GUILD,
			USER_ID,
			expect.objectContaining({ id: "fruit_picker", slot: "title" }),
			2_500,
		);

		await expect(shopPress("buy", "titles", "stash_finder")).rejects.toThrow(/Not for sale/);
		expect(repository.buyCosmetic).toHaveBeenCalledTimes(1);
	});

	it("puts on and takes off only a title the member has", async () => {
		repository.lookAtAccount.mockResolvedValue({ ...ACCOUNT, cosmetics: ["fruit_picker"] });
		await shopPress("wear", "titles", "fruit_picker");
		await shopPress("off", "titles", "fruit_picker");
		expect(repository.wearCosmetic.mock.calls).toEqual([
			[GUILD, USER_ID, "title", "fruit_picker"],
			[GUILD, USER_ID, "title", null],
		]);
		await expect(shopPress("wear", "titles", "mango_royalty")).rejects.toThrow(/do not have that one/);
	});

	it("gives the Doctor's job to somebody with a Laptop and ten shifts, and never sells a retired one", async () => {
		const laptop = { itemId: "laptop", name: "Laptop", emoji: "💻", quantity: 1 };
		repository.lookAtAccount.mockResolvedValue({ ...ACCOUNT, inventory: [laptop], worked: 9 });
		await expect(shopPress("buy", "jobs", "doctor")).rejects.toThrow(/10 shifts/);
		await expect(shopPress("buy", "jobs", "cashier")).rejects.toThrow(/no longer going/);
		expect(repository.takeJob).not.toHaveBeenCalled();

		repository.lookAtAccount.mockResolvedValue({ ...ACCOUNT, inventory: [laptop], worked: 10 });
		await shopPress("buy", "jobs", "doctor");
		expect(repository.takeJob).toHaveBeenCalledWith(GUILD, USER_ID, "Doctor", expect.anything());
	});

	/** The button sits on whatever message the title was won on, which has to stay as it is. */
	it("puts a title on from where it was won, answering privately", async () => {
		repository.lookAtAccount.mockResolvedValue({ ...ACCOUNT, cosmetics: ["team_player"] });
		const won = { ...pressed(), reply: jest.fn((_answer: object) => Promise.resolve()) };
		const putOn = (id: string) =>
			shop.run(won as never, { client: createMockClient(), action: "put-on", args: [id, USER_ID] });

		await putOn("team_player");
		expect(repository.wearCosmetic).toHaveBeenCalledWith(GUILD, USER_ID, "title", "team_player");
		expect(won.update).not.toHaveBeenCalled();
		expect(won.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));

		await expect(putOn("stash_finder")).rejects.toThrow(/do not have that one/);
		await expect(putOn("leaf")).rejects.toThrow(/do not have that one/);
		expect(repository.wearCosmetic).toHaveBeenCalledTimes(1);
	});

	it("opens the part picked in the menu, and the pets of the rarity picked", async () => {
		repository.lookAtAccount.mockResolvedValue(ACCOUNT);
		const picks = async (action: string, value: string) => {
			const update = jest.fn((_screen: object) => Promise.resolve());
			const menu = pressed({ isButton: () => false, isStringSelectMenu: () => true, values: [value], update });
			await shopPress(action, "items", "-", [], menu);
			return textOf(update.mock.calls[0]![0] as never);
		};
		expect(await picks("go", "property")).toContain("Small Apartment");
		expect(await picks("go", "looks")).toContain("Fruit Picker");
		expect(await picks("go", "home")).toContain("Houses and businesses");
		expect(await picks("rarity", "rare")).toContain("Lynx");
		expect(await picks("rarity", "all")).toContain("Fennec");
	});

	it("leaves a job only after asking, and only when there is one", async () => {
		repository.lookAtAccount.mockResolvedValue({ ...ACCOUNT, job: "Doctor" });
		await shopPress("quit", "jobs", "-");
		expect(repository.leaveJob).not.toHaveBeenCalled();
		await shopPress("quit-yes", "jobs", "-");
		expect(repository.leaveJob).toHaveBeenCalledWith(GUILD, USER_ID, "Unemployed");

		repository.lookAtAccount.mockResolvedValue({ ...ACCOUNT, job: "Unemployed" });
		await expect(shopPress("quit-yes", "jobs", "-")).rejects.toThrow(/no job to leave/);
	});

	/** Pressing Sell twice paid the half price back twice for one house. */
	it("refunds a house only for the press that sold it", async () => {
		repository.lookAtAccount.mockResolvedValue({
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

		expect(repository.sellHouse).toHaveBeenCalledWith(
			GUILD,
			USER_ID,
			expect.objectContaining({ houseId: "small_apartment", value: 1_000 }),
			600,
		);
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

		repository.lookAtAccount.mockResolvedValue(owned(new Date(), null));
		await shopPress("sell-yes", "businesses", "coffee_shop").catch(() => undefined);
		const [, , , newer] = repository.removeBusiness.mock.calls[0] ?? [];

		jest.clearAllMocks();
		repository.lookAtAccount.mockResolvedValue(owned(new Date(Date.now() - 3 * day), new Date(Date.now() - day)));
		await shopPress("sell-yes", "businesses", "coffee_shop").catch(() => undefined);
		const [, , , older] = repository.removeBusiness.mock.calls[0] ?? [];

		expect(older).toBeGreaterThan(0);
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
	expect(recordAudit).toHaveBeenCalledWith(
		expect.objectContaining({ actorId: USER_ID, action: "economy.reset", source: "command" }),
	);
});
