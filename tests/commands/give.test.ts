import give from "@commands/economy/give.command";
import reset from "@commands/economy/reset.command";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { giveByHand } from "@lib/economy/giftActions.util";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/economyRepository", () => ({
	adjustWallet: jest.fn(() => Promise.resolve({ wallet: 500, bank: 0 })),
	adjustBank: jest.fn(() => Promise.resolve({ wallet: 0, bank: 500 })),
	deleteAccount: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@lib/economy/giftActions.util", () => ({ giveByHand: jest.fn(() => Promise.resolve("given")) }));
jest.mock("@database/repositories/levelRepository", () => ({ addXp: jest.fn(() => Promise.resolve({ level: 2 })) }));

const user = { id: "100000000000000002", username: "kit", bot: false };

beforeEach(() => jest.clearAllMocks());

/** The dashboard always wrote down who handed money out; the command that does the same said nothing afterwards. */
it.each([
	[give, "currency", { user, amount: 500, destination: "bank" }, "member.money", "Added 500 to kit's bank"],
	[give, "xp", { user, amount: 500 }, "member.level", "Gave kit 500 XP"],
	[give, "prize", { user, prize: "gift:title:big_spender:1" }, "member.gift", "Gave kit Title: Big Spender"],
	[give, "prize", { user, prize: "kitsune" }, "member.gift", "Gave kit Pet: Kitsune"],
	[reset, "user", { user }, "member.money", "Wiped kit's economy account"],
] as const)("records who ran /%s %s", async (command, name, options, action, summary) => {
	const interaction = createMockInteraction({ options: options as never });
	const part = command.subcommands?.find((one) => one.name === name);
	await part?.run(interaction, createMockClient());

	expect(recordAudit).toHaveBeenCalledWith(
		expect.objectContaining({ actorId: interaction.user.id, action, summary, source: "command" }),
	);
});

it("gives nothing for words that name nothing, and offers no money, which /give currency gives", async () => {
	const prize = give.subcommands?.find(({ name }) => name === "prize");
	const interaction = createMockInteraction({ options: { user, prize: "a mug" } as never });
	await expect(prize?.run(interaction, createMockClient())).rejects.toThrow("Pick what to give");
	expect(giveByHand).not.toHaveBeenCalled();

	const respond = jest.fn((_choices: { name: string }[]) => Promise.resolve());
	await give.autocomplete?.({ options: { getFocused: () => "500" }, respond } as never, createMockClient());
	expect(respond).toHaveBeenCalledWith([]);
});

it("offers a pet to somebody who has one, with a button only they can press", async () => {
	jest.mocked(giveByHand).mockResolvedValueOnce("waiting");
	const interaction = createMockInteraction({ options: { user, prize: "kitsune" } as never });
	await give.subcommands?.find(({ name }) => name === "prize")?.run(interaction, createMockClient());

	const sent = interaction.sent.at(-1);
	expect(JSON.stringify(sent)).toMatch(new RegExp(`pet:offer:fox:[0-9a-f-]{36}:${user.id}`));
	expect(sent).toMatchObject({ content: `<@${user.id}>`, allowedMentions: { parse: [], users: [user.id] } });
	expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ summary: "Offered kit Pet: Kitsune" }));
});
