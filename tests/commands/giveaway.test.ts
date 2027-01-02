import { PermissionsBitField } from "discord.js";
import giveaway from "@commands/giveaway/giveaway.command";
import { UserFacingError } from "@core/errors";
import { findGiveaway, findGiveawayByMessage } from "@database/repositories/giveawayRepository";
import { endGiveaway, listGiveaways, rerollGiveaway, startGiveaway } from "@lib/giveaways";
import { type GiveawayRow, type GiveawayStatus } from "@testify/shared";
import { createMockClient, createMockInteraction, createMockUser, type MockOptions } from "@tests/helpers/mocks";

jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@lib/giveaways", () => ({
	...jest.requireActual<object>("@lib/giveaways"),
	listGiveaways: jest.fn(),
	startGiveaway: jest.fn(),
	unavailableKinds: jest.fn(() => Promise.resolve([])),
	endGiveaway: jest.fn(() => Promise.resolve(null)),
	rerollGiveaway: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/giveawayRepository", () => ({
	...jest.requireActual<object>("@database/repositories/giveawayRepository"),
	findGiveaway: jest.fn(() => Promise.resolve(null)),
	findGiveawayByMessage: jest.fn(() => Promise.resolve(null)),
}));

const ID = "a".repeat(24);
const MESSAGE = "800000000000000999";

const run = async (name: string, options: MockOptions): Promise<string> => {
	const subcommand = giveaway.subcommands?.find((candidate) => candidate.name === name);
	const interaction = createMockInteraction({ subcommand: name, options });
	await subcommand?.run(interaction, createMockClient());
	return interaction.guild?.id ?? "";
};

beforeEach(() => {
	jest.clearAllMocks();
});

/** A manager could once end another server's giveaway by the id of its message. */
it("refuses a giveaway that is not in this server", async () => {
	await expect(run("end", { giveaway: "999999999999999999" })).rejects.toBeInstanceOf(UserFacingError);
	await expect(run("end", { giveaway: ID })).rejects.toBeInstanceOf(UserFacingError);
	expect(endGiveaway).not.toHaveBeenCalled();
});

it("finds one by a link to its message as well as by picking it, and replaces only the winner named", async () => {
	const found = { id: ID, prize: "Mug", gift: null } as never;
	jest.mocked(findGiveawayByMessage).mockResolvedValue(found);
	jest.mocked(findGiveaway).mockResolvedValue(found);

	const guildId = await run("reroll", { giveaway: `https://discord.com/channels/9/4/${MESSAGE}` });
	expect(findGiveawayByMessage).toHaveBeenCalledWith(guildId, MESSAGE);
	expect(rerollGiveaway).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), ID, null, { mayGive: false });

	await run("reroll", { giveaway: ID, replace: createMockUser({ id: "100000000000000009" }) });
	expect(rerollGiveaway).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), ID, "100000000000000009", {
		mayGive: false,
	});
});

it("takes the common requirements as options, and holds the post back while the rest are chosen", async () => {
	jest.mocked(startGiveaway).mockResolvedValue({
		id: ID,
		prize: "Mug",
		status: "draft",
		startAt: new Date(),
		requirements: [{ kind: "level", count: 5 }],
		anyRequirement: false,
	} as never);

	await run("start", { prize: "Mug", duration: "1h", "needs-level": 5, "needs-messages": 40, "choose-entry": true });

	expect(startGiveaway).toHaveBeenCalledWith(
		expect.anything(),
		expect.anything(),
		expect.objectContaining({
			draft: true,
			requirements: [
				{ kind: "level", count: 5 },
				{ kind: "messages", count: 40, days: 30 },
			],
		}),
		expect.anything(),
	);
});

it("refuses a length it cannot read before starting anything", async () => {
	await expect(run("start", { prize: "Nitro", duration: "soon" })).rejects.toThrow(/length of time/);
	expect(startGiveaway).not.toHaveBeenCalled();
});

it("offers this server's giveaways by prize, only the running ones to end", async () => {
	const row = (id: string, prize: string, status: GiveawayStatus): GiveawayRow => ({
		id,
		messageId: null,
		channelId: "500000000000000005",
		prize,
		description: "",
		winnerCount: 1,
		status,
		startAt: new Date().toISOString(),
		endAt: new Date().toISOString(),
		durationMs: 60_000,
		entries: 0,
		winners: [],
		canReroll: false,
		hostedBy: null,
		gift: null,
		waiting: [],
		requirements: [],
		anyRequirement: false,
		takesRequirements: true,
	});
	jest.mocked(listGiveaways).mockResolvedValue([row("1", "Nitro", "running"), row("2", "Mug", "ended")]);
	const offered = async (subcommand: string): Promise<unknown> => {
		const respond = jest.fn();
		const interaction = {
			guildId: "400000000000000004",
			options: { getSubcommand: () => subcommand, getFocused: () => "" },
			respond,
		};
		await giveaway.autocomplete?.(interaction as never, createMockClient());
		return respond.mock.calls[0]?.[0];
	};

	expect(await offered("end")).toEqual([{ name: "Nitro · running", value: "1" }]);
	expect(await offered("delete")).toHaveLength(2);
});

it("offers what was typed before anything to hand over, and only an administrator is offered that", async () => {
	const offered = async (administrator: boolean) => {
		const respond = jest.fn((_choices: { name: string; value: string }[]) => Promise.resolve());
		const interaction = {
			guildId: "900000000000000001",
			memberPermissions: { has: () => administrator },
			options: { getSubcommand: () => "start", getFocused: () => "spender" },
			respond,
		};
		await giveaway.autocomplete?.(interaction as never, createMockClient());
		return respond.mock.calls[0]?.[0];
	};

	const typed = { name: "spender", value: "spender" };
	expect(await offered(true)).toEqual([
		typed,
		{ name: "Title: Big Spender · I hand it over", value: "gift:title:big_spender:1" },
	]);
	expect(await offered(false)).toEqual([typed]);
});

describe("the prize as it was sent", () => {
	const start = async (prize: string, administrator = true) => {
		const posted = { id: ID, prize, status: "running", endAt: new Date(), winnerCount: 1 };
		jest.mocked(startGiveaway).mockResolvedValue(posted as never);
		const interaction = createMockInteraction({
			subcommand: "start",
			options: { prize, duration: "1h" },
			overrides: { memberPermissions: new PermissionsBitField(administrator ? "Administrator" : "ManageGuild") },
		});
		await giveaway.subcommands?.find(({ name }) => name === "start")?.run(interaction, createMockClient());
		return { made: jest.mocked(startGiveaway).mock.lastCall?.[2], said: JSON.stringify(interaction.sent.at(-1)) };
	};
	const bob = { kind: "pet", id: "hedgehog", amount: 1 };

	/** A giveaway for `bob` was once only a word, so its winner had a pet coming that nobody was going to give them. */
	it("hands over the pet a prize names in full, and says so", async () => {
		const { made, said } = await start("bob");
		expect(made).toMatchObject({ prize: "Bob", gift: bob });
		expect(said).toContain("from me by itself");
	});

	it("says staff hand over anything else, and how to have the bot do it where it could", async () => {
		const mug = await start("A mug");
		expect(mug.made).toMatchObject({ prize: "A mug", gift: null });
		expect(mug.said).toContain("You hand this prize over yourself.");
		expect(mug.said).not.toContain("For me to");

		const laptop = await start("laptop");
		expect(laptop.made).toMatchObject({ gift: null });
		expect(laptop.said).toContain("pick it from the list");
	});

	it("keeps words picked as words, and never hands over for somebody who may not give", async () => {
		expect((await start("words:bob")).made).toMatchObject({ prize: "bob", gift: null });

		const manager = await start("bob", false);
		expect(manager.made).toMatchObject({ prize: "bob", gift: null });
		expect(manager.said).toContain("an administrator has to start the giveaway");
	});
});

it("offers the pet first once it is named in full, with the words as the other choice", async () => {
	const respond = jest.fn((_choices: { name: string; value: string }[]) => Promise.resolve());
	const interaction = {
		guildId: "900000000000000001",
		memberPermissions: { has: () => true },
		options: { getSubcommand: () => "start", getFocused: () => "bob" },
		respond,
	};
	await giveaway.autocomplete?.(interaction as never, createMockClient());
	expect(respond.mock.calls[0]?.[0]).toEqual([
		{ name: "Pet: Bob · I hand it over", value: "gift:pet:hedgehog:1" },
		{ name: "bob · you hand it over", value: "words:bob" },
	]);
});
