import { MessageFlags, type ModalBuilder } from "discord.js";
import balance from "@buttons/balance";
import money from "@buttons/money";
import { parseCustomId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { deposit, lookAtAccount, withdraw } from "@database/repositories/economyRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { BALANCE_PANEL_ID, MONEY_PANEL_ID } from "@lib/economy/economy.constants";
import { claimDaily } from "@lib/economy/economyActions.util";
import { idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ paceRate: 100, payRate: 100, passiveRate: 100 })),
}));
jest.mock("@database/repositories/shopRoleRepository", () => ({ listShopRoles: jest.fn(() => Promise.resolve([])) }));
jest.mock("@lib/economy/economyActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/economyActions.util"),
	claimDaily: jest.fn(),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	lookAtAccount: jest.fn(),
	getOrCreateAccount: jest.fn(() => Promise.resolve({ worked: 0, job: "Unemployed", deeds: {}, bank: 400 })),
	deposit: jest.fn(),
	withdraw: jest.fn(),
}));

const OWNER = "100000000000000001";
const ACCOUNT = {
	wallet: 1_000,
	bank: 400,
	lastDaily: null,
	inventory: [],
	house: null,
	businesses: [],
	job: "Unemployed",
	pet: null,
	createdAt: new Date(0),
};

function pressed() {
	return {
		guild: { id: "900000000000000001", members: { fetch: jest.fn(() => Promise.resolve(null)) } },
		user: { id: OWNER, username: "kermit", displayAvatarURL: () => "https://cdn.example/a.png" },
		isButton: () => true,
		isModalSubmit: () => false,
		update: jest.fn(() => Promise.resolve()),
	};
}

const client = {} as never;

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(lookAtAccount).mockResolvedValue(ACCOUNT as never);
	jest.mocked(deposit).mockResolvedValue({ wallet: 750, bank: 650 } as never);
});

function sent(interaction: ReturnType<typeof pressed>): ContainerMessage & { embeds?: unknown } {
	return (interaction.update.mock.calls as unknown as [ContainerMessage][])[0]![0];
}

describe("the balance panel's buttons", () => {
	/** Deposit swapped the V2 panel for an embed, and Discord refused the whole update. */
	it.each(["dep", "wit", "shop", "inv", "refresh"])(
		"keeps %s a V2 message, as the panel it replaces",
		async (action) => {
			const interaction = pressed();
			await balance.run(interaction as never, { client, action, args: [OWNER] });

			const payload = sent(interaction);
			expect(payload.flags & MessageFlags.IsComponentsV2).toBeTruthy();
			expect(payload.embeds).toBeUndefined();
		},
	);

	/** A second press drew "already claimed" on the panel under a tick, as though it had paid. */
	it("refuses a daily already claimed privately, leaving the panel as it was", async () => {
		jest.mocked(claimDaily).mockResolvedValue({ claimed: false, message: "You have already claimed today." });
		const interaction = pressed();

		await expect(balance.run(interaction as never, { client, action: "daily", args: [OWNER] })).rejects.toEqual(
			new UserFacingError("You have already claimed today."),
		);
		expect(interaction.update).not.toHaveBeenCalled();
	});

	it("opens the shop with a way back to the balance panel", async () => {
		const interaction = pressed();
		await balance.run(interaction as never, { client, action: "shop", args: [OWNER] });

		expect(idsOf(sent(interaction))).toContain(`${BALANCE_PANEL_ID}:refresh:${OWNER}`);
	});
});

describe("moving money", () => {
	it("goes back to the balance panel, saying what moved, when it was opened from there", async () => {
		const interaction = pressed();
		await money.run(interaction as never, { client, action: "dep-bal", args: ["250", "quarter", OWNER] });

		expect(deposit).toHaveBeenCalledWith("900000000000000001", OWNER, 250);
		expect(textOf(sent(interaction))).toContain("Deposited **250** mesos.");
		expect(idsOf(sent(interaction))).toContain(`${BALANCE_PANEL_ID}:dep:${OWNER}`);
	});

	it("ends on its own V2 result when it was opened by /deposit", async () => {
		const interaction = pressed();
		await money.run(interaction as never, { client, action: "dep", args: ["250", "quarter", OWNER] });

		const payload = sent(interaction);
		expect(payload.flags & MessageFlags.IsComponentsV2).toBeTruthy();
		expect(textOf(payload)).toContain("Deposited 250");
		expect(idsOf(payload).filter((id) => id.startsWith(MONEY_PANEL_ID))).toEqual([]);
	});

	/** The form left out whose it was, so the check on every press turned its own owner away. */
	it.each([
		["dep-bal", deposit],
		["dep", deposit],
		["wit-bal", withdraw],
		["wit", withdraw],
	])("moves the amount typed into the %s form, which its own owner may send", async (action, moved) => {
		jest.mocked(moved).mockResolvedValue({ wallet: 750, bank: 650 } as never);
		const showModal = jest.fn<Promise<void>, [ModalBuilder]>(() => Promise.resolve());
		const pressing = { ...pressed(), showModal };
		await money.run(pressing as never, { client, action: `${action}-custom`, args: [OWNER] });

		const form = parseCustomId(showModal.mock.calls[0]![0].toJSON().custom_id);
		expect(form.args.at(-1)).toBe(OWNER);

		const sending = {
			...pressed(),
			isButton: () => false,
			isModalSubmit: () => true,
			isFromMessage: () => true,
			fields: { getTextInputValue: () => "1,250" },
		};
		await money.run(sending as never, { client, ...form });
		expect(moved).toHaveBeenCalledWith("900000000000000001", OWNER, 1_250);
		expect(sending.update).toHaveBeenCalled();
	});
});
