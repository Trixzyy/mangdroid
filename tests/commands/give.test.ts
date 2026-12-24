import give from "@commands/economy/give.command";
import reset from "@commands/economy/reset.command";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/economyRepository", () => ({
	adjustWallet: jest.fn(() => Promise.resolve({ wallet: 500, bank: 0 })),
	adjustBank: jest.fn(() => Promise.resolve({ wallet: 0, bank: 500 })),
	deleteAccount: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@database/repositories/levelRepository", () => ({ addXp: jest.fn(() => Promise.resolve({ level: 2 })) }));

const user = { id: "100000000000000002", username: "kit", bot: false };

/** The dashboard always wrote down who handed money out; the command that does the same said nothing afterwards. */
it.each([
	[give, "currency", { user, amount: 500, destination: "bank" }, "member.money", "Added 500 to kit's bank"],
	[give, "xp", { user, amount: 500 }, "member.level", "Gave kit 500 XP"],
	[reset, "user", { user }, "member.money", "Wiped kit's economy account"],
] as const)("records who ran /%s %s", async (command, name, options, action, summary) => {
	const interaction = createMockInteraction({ options: options as never });
	const part = command.subcommands?.find((one) => one.name === name);
	await part?.run(interaction, createMockClient());

	expect(recordAudit).toHaveBeenCalledWith(
		expect.objectContaining({ actorId: interaction.user.id, action, summary, source: "command" }),
	);
});
