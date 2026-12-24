import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { defineMessageHandler, runMessageHandlers } from "@core/message";
import { CHANNEL_ID, createMockClient, createMockMessage, GUILD_ID } from "@tests/helpers/mocks";

let mockAway = false;
jest.mock("@database/connection", () => ({
	databaseBack: () => Promise.resolve(!mockAway),
	databaseConnected: () => false,
	databaseLost: () => mockAway,
}));

afterEach(() => {
	mockAway = false;
});

async function failWith(error: Error) {
	const logger = { warn: jest.fn(), error: jest.fn() };
	const later = jest.fn(() => Promise.resolve());
	const client = createMockClient({
		logger: logger as never,
		messageHandlers: [
			defineMessageHandler({ name: "failing", run: () => Promise.reject(error) }),
			defineMessageHandler({ name: "later", run: later }),
		],
	});

	await runMessageHandlers(createMockMessage(), client);
	return { ...logger, later };
}

const where = { handler: "failing", guildId: GUILD_ID, channelId: CHANNEL_ID };

describe("a message handler that fails", () => {
	it("is logged as an error with where it happened, and the handlers after it still run", async () => {
		const { error, warn, later } = await failWith(new Error("broken"));

		expect(error).toHaveBeenCalledWith(
			expect.objectContaining(where),
			expect.stringContaining("[MESSAGE_HANDLER_ERROR]"),
		);
		expect(warn).not.toHaveBeenCalled();
		expect(later).toHaveBeenCalled();
	});

	/** A permission a server has not given is that server's to change, so it is not reported as a bug. */
	it("is a warning when Discord refused it for a missing permission", async () => {
		const code = RESTJSONErrorCodes.MissingPermissions;
		const refused = new DiscordAPIError({ message: "Missing Permissions", code }, code, 403, "POST", "u", {});
		const { error, warn } = await failWith(refused);

		expect(warn).toHaveBeenCalledWith(expect.objectContaining(where), expect.any(String));
		expect(error).not.toHaveBeenCalled();
	});
});

/** Every handler reads something, so with the database away each message waited ten seconds and then failed. */
it("runs only the handlers that manage without the database while it is away", async () => {
	mockAway = true;
	const [reads, manages] = [jest.fn(() => Promise.resolve()), jest.fn(() => Promise.resolve())];
	const client = createMockClient({
		messageHandlers: [
			defineMessageHandler({ name: "reads", run: reads }),
			defineMessageHandler({ name: "manages", withoutDatabase: true, run: manages }),
		],
	});

	await runMessageHandlers(createMockMessage(), client);

	expect(reads).not.toHaveBeenCalled();
	expect(manages).toHaveBeenCalled();
});

it("logs a handler that fails for every message once, not once a message", async () => {
	expect((await failWith(new Error("the same fault"))).error).toHaveBeenCalledTimes(1);
	expect((await failWith(new Error("the same fault"))).error).not.toHaveBeenCalled();
});
