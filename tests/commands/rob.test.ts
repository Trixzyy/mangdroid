import { type APIEmbed } from "discord.js";
import rob from "@commands/economy/rob.command";
import type * as Economy from "@lib/economy";
import { createMockClient, createMockInteraction, createMockUser } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ robbing: true })),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	getOrCreateAccount: jest.fn(() => Promise.resolve({ wallet: 1_000, lastRobbed: null })),
	findAccount: jest.fn(() => Promise.resolve({ wallet: 10_000 })),
	claimCooldown: jest.fn(() => Promise.resolve(true)),
	removeInventoryItem: jest.fn(() => Promise.resolve(false)),
	debitWallet: jest.fn(() => Promise.resolve({ wallet: 850 })),
	sendMoney: jest.fn(() => Promise.resolve({ from: { wallet: 900 }, arrived: true })),
	incrementCounters: jest.fn(() => Promise.resolve()),
}));
jest.mock("@lib/economy", () => ({
	...jest.requireActual<object>("@lib/economy"),
	planRobbery: jest.fn(),
}));

const repository = jest.requireMock("@database/repositories/economyRepository");
const tuning = jest.requireMock("@database/repositories/tuningRepository");
const { planRobbery } = jest.requireMock("@lib/economy");
const { ROBBERY_SCENES } = jest.requireActual<typeof Economy>("@lib/economy");

const TARGET = createMockUser({ id: "300000000000000003", username: "bob", displayName: "Bob" });

function scene(name: string): Economy.SceneRule | undefined {
	return ROBBERY_SCENES.find((rule) => rule.scene === name);
}

async function robbed(): Promise<APIEmbed> {
	const interaction = createMockInteraction({ options: { user: TARGET } });
	await rob.run?.(interaction, createMockClient());

	const payload = interaction.sent[0] as { embeds: { toJSON(): APIEmbed }[] };
	return payload.embeds[0]!.toJSON();
}

beforeEach(() => jest.clearAllMocks());

describe("/rob", () => {
	/** A server that switched robbing off must not lose a coin to it, however the command was reached. */
	it("refuses before anything is read when the server has switched robbing off", async () => {
		tuning.getTuning.mockResolvedValueOnce({ robbing: false });

		await expect(robbed()).rejects.toThrow(/switched off/);
		expect(repository.getOrCreateAccount).not.toHaveBeenCalled();
		expect(repository.debitWallet).not.toHaveBeenCalled();
	});

	/** The old embed said "Robbery successful" and nothing about whose money it was. */
	it("leads with what was taken, and names who was robbed in the title, the story and the picture", async () => {
		planRobbery.mockReturnValue({ rule: scene("clean"), amount: 1_000, line: "{target} lost **{amount}**." });
		repository.getOrCreateAccount.mockResolvedValueOnce({ wallet: 1_000, lastRobbed: null });
		repository.getOrCreateAccount.mockResolvedValueOnce({ wallet: 2_000, lastRobbed: null });

		const built = await robbed();

		expect(built.description).toMatch(/^## \S+ You robbed Bob\n/);
		expect(built.description?.split("\n")).toEqual([
			"## 💰 You robbed Bob",
			"**+🪙 1,000 mesos**",
			"",
			"**Bob** lost **1,000 mesos**.",
			"",
			"👛 **Your wallet** 2,000 mesos",
			expect.stringMatching(/^\S+ \*\*Next try\*\* <t:.+:R>$/),
		]);
		expect(built.thumbnail?.url).toBe("https://cdn.discord/avatar.png");
		expect(repository.sendMoney).toHaveBeenCalledWith(
			expect.objectContaining({ fromId: "300000000000000003", amount: 1_000, out: "robbery-lost" }),
		);
	});

	it("hands a fought-back fine to the person you tried to rob", async () => {
		planRobbery.mockReturnValue({ rule: scene("fought"), amount: 100, line: "{target} took **{amount}**." });

		const built = await robbed();

		expect(built.description).toMatch(/^## \S+ Your robbery of Bob failed\n/);
		expect(built.description).toContain("\n**−100 mesos to Bob**\n");
		expect(repository.sendMoney).toHaveBeenCalledWith(
			expect.objectContaining({ toId: "300000000000000003", amount: 100, into: "compensation-received" }),
		);
	});

	it("keeps a police fine, rather than giving it to anybody", async () => {
		planRobbery.mockReturnValue({ rule: scene("caught"), amount: 150, line: "Fined **{amount}**." });

		await robbed();

		expect(repository.sendMoney).not.toHaveBeenCalled();
		expect(repository.debitWallet).toHaveBeenCalledWith(expect.any(String), expect.any(String), 150, "robbery-fine");
	});

	it("says nothing was lost when the robber just walks away", async () => {
		planRobbery.mockReturnValue({ rule: scene("slipped"), amount: 0, line: "{target} got away." });

		const built = await robbed();

		expect(built.description).toContain("\n**Nothing lost**\n");
		expect(repository.debitWallet).not.toHaveBeenCalled();
	});

	it("names whose padlock held", async () => {
		repository.removeInventoryItem.mockResolvedValueOnce(true);

		const built = await robbed();

		expect(built.description).toMatch(/^## \S+ Bob's padlock held\n/);
		expect(planRobbery).not.toHaveBeenCalled();
	});
});
