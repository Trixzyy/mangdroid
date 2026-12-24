import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import handler from "@buttons/tuning";
import { saveTuning } from "@database/repositories/tuningRepository";
import { DEFAULT_TUNING } from "@testify/shared";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve(DEFAULT_TUNING)),
	saveTuning: jest.fn((_guildId: string, changes: object) => Promise.resolve({ ...DEFAULT_TUNING, ...changes })),
}));

const OWNER = "100000000000000001";

function pressed(kind: "button" | "modal", typed = "") {
	return {
		guild: { id: "900000000000000001" },
		user: { id: OWNER },
		memberPermissions: new PermissionsBitField(PermissionFlagsBits.ManageGuild),
		isStringSelectMenu: () => false,
		isButton: () => kind === "button",
		isModalSubmit: () => kind === "modal",
		isMessageComponent: () => kind === "button",
		isFromMessage: () => true,
		fields: { getTextInputValue: () => typed },
		showModal: jest.fn(() => Promise.resolve()),
		update: jest.fn(() => Promise.resolve()),
	};
}

async function run(action: string, interaction: ReturnType<typeof pressed>): Promise<void> {
	await handler.run(interaction as never, { action, args: [OWNER], client: {} } as never);
}

beforeEach(() => jest.mocked(saveTuning).mockClear());

describe("the amounts on the economy panel", () => {
	it.each([
		["wallet", "500"],
		["send", "100000"],
	])("opens %s with what is stored", async (action, stored) => {
		const interaction = pressed("button");
		await run(action, interaction);
		expect(JSON.stringify(interaction.showModal.mock.calls)).toContain(`"value":"${stored}"`);
	});

	it.each([
		["wallet-save", "1,000", { startingWallet: 1_000 }],
		["send-save", "250,000", { newAccountSend: 250_000 }],
		["send-save", "0", { newAccountSend: 0 }],
	])("saves %s typed as %s", async (action, typed, changes) => {
		await run(action, pressed("modal", typed));
		expect(saveTuning).toHaveBeenCalledWith(expect.any(String), changes, OWNER);
	});

	/** An empty box reads as 0, which here would take the limit off. */
	it.each(["", " ", "-1", "1.5", "lots", "10,000,001"])("refuses %j", async (typed) => {
		await expect(run("send-save", pressed("modal", typed))).rejects.toThrow(/whole number/);
		expect(saveTuning).not.toHaveBeenCalled();
	});
});
