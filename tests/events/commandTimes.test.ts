import { Collection } from "discord.js";
import { type TestifyClient } from "@core/client";
import { type Command } from "@core/command";
import { UserFacingError } from "@core/errors";
import interactionCreate from "@events/command/interactionCreate.event";
import prefixCommands from "@events/message/prefixCommands.event";
import { recordCommandTime } from "@lib/bot";
import { createMockClient, createMockInteraction, createMockMessage } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({ checkCommand: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@lib/bot", () => ({
	logCommandUse: jest.fn(),
	recordCommandTime: jest.fn(),
	recordPrefixRun: jest.fn(),
	measured: jest.fn((_client: unknown, _interaction: unknown, work: () => Promise<void>) => work()),
}));
jest.mock("@database/repositories/prefixRepository", () => ({
	getPrefixConfig: jest.fn(() => Promise.resolve({ prefix: "t?", isEnabled: true })),
}));
jest.mock("@database/repositories/noticeRepository", () => ({ listNotices: jest.fn(() => Promise.resolve([])) }));

function clientWhose(run: NonNullable<Command["run"]>): TestifyClient {
	const ping: Command = { name: "ping", description: "Pings.", category: "info", run };
	return createMockClient({ commands: new Collection([["ping", ping]]) });
}

const slash = async (client: TestifyClient): Promise<unknown> =>
	interactionCreate.run(
		client,
		createMockInteraction({ overrides: { commandName: "ping", isAutocomplete: (() => false) as never } }),
	);

const prefix = async (client: TestifyClient): Promise<unknown> =>
	prefixCommands.run(createMockMessage({ content: "t?ping" }), client);

describe.each([
	["a slash command", slash],
	["a prefix command", prefix],
])("what the status page counts for %s", (_name, use) => {
	it("counts a mistake the bot explained as a run that worked", async () => {
		await use(clientWhose(() => Promise.reject(new UserFacingError("You cannot do that yet."))));

		expect(recordCommandTime).toHaveBeenCalledWith(expect.any(Number), true);
	});

	it("counts a bug as a failure", async () => {
		await use(clientWhose(() => Promise.reject(new Error("broken"))));

		expect(recordCommandTime).toHaveBeenCalledWith(expect.any(Number), false);
	});
});
