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
	breakPadlock: jest.fn(() => Promise.resolve(false)),
	releaseCooldown: jest.fn(() => Promise.resolve()),
	takeFine: jest.fn((_guildId: string, _userId: string, fine: number) =>
		Promise.resolve({ from: { wallet: 850 }, paid: fine, fromBank: 0 }),
	),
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
		expect(repository.takeFine).not.toHaveBeenCalled();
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
		expect(repository.takeFine).toHaveBeenCalledWith(expect.any(String), expect.any(String), 100, TARGET.id);
	});

	it("keeps a police fine, rather than giving it to anybody", async () => {
		planRobbery.mockReturnValue({ rule: scene("caught"), amount: 150, line: "Fined **{amount}**." });

		await robbed();

		expect(repository.sendMoney).not.toHaveBeenCalled();
		expect(repository.takeFine).toHaveBeenCalledWith(expect.any(String), expect.any(String), 150, null);
	});

	it("says nothing was lost when the robber just walks away", async () => {
		planRobbery.mockReturnValue({ rule: scene("slipped"), amount: 0, line: "{target} got away." });

		const built = await robbed();

		expect(built.description).toContain("\n**Nothing lost**\n");
		expect(repository.takeFine).not.toHaveBeenCalled();
	});

	it("says what a fine really cost, and how much of it came out of the bank", async () => {
		planRobbery.mockReturnValue({ rule: scene("caught"), amount: 250, line: "Fined **{amount}**." });
		repository.takeFine.mockResolvedValueOnce({ from: { wallet: 0 }, paid: 180, fromBank: 80 });

		const built = await robbed();

		expect(built.description).toContain("**−180 mesos**");
		expect(built.description).toContain("Your wallet was short, so 80 mesos of it came out of your bank.");
	});

	it("refuses somebody robbed a moment ago without using up the robber's try", async () => {
		repository.findAccount.mockResolvedValueOnce({
			wallet: 10_000,
			robberyProtectedUntil: new Date(Date.now() + 30 * 60_000),
		});

		await expect(robbed()).rejects.toThrow(/robbed not long ago.*\*\*(30m|29m)/);
		expect(repository.claimCooldown).not.toHaveBeenCalled();
	});

	it("gives the try back when somebody else robbed them first", async () => {
		planRobbery.mockReturnValue({ rule: scene("clean"), amount: 1_000, line: "{target} lost **{amount}**." });
		repository.sendMoney.mockResolvedValueOnce(null);

		await expect(robbed()).rejects.toThrow(/first/);
		const claimedAt = repository.claimCooldown.mock.calls[0][4];
		expect(repository.releaseCooldown).toHaveBeenCalledWith(
			expect.any(String),
			expect.any(String),
			"rob",
			claimedAt,
			null,
		);
	});

	it("names whose padlock held", async () => {
		repository.breakPadlock.mockResolvedValueOnce(true);

		const built = await robbed();

		expect(built.description).toMatch(/^## \S+ Bob's padlock held\n/);
		expect(planRobbery).not.toHaveBeenCalled();
	});
});
