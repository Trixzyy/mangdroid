import {
	Collection,
	DiscordAPIError,
	type Guild,
	PermissionsBitField,
	RESTJSONErrorCodes,
	type TextChannel,
	type User,
} from "discord.js";
import { strings } from "@config/strings";
import { UserFacingError } from "@core/errors";
import { type TicketRecord, type TicketSetupRecord } from "@database/models/tickets.schema";
import {
	claimTicket,
	createTicket,
	deleteTicket,
	findOpenTicket,
	setTicketLocked,
} from "@database/repositories/ticketRepository";
import {
	claimTicketFor,
	closeTicket,
	lockTicket,
	openTicket,
	readersOf,
	requireTranscriptPostable,
} from "@lib/tickets/ticketFlow.util";
import { hostTranscript } from "@lib/tickets/transcript.util";
import { drawFile } from "@lib/tickets/transcriptDraw.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@lib/tickets/transcriptDraw.util", () => ({ drawFile: jest.fn(() => Promise.resolve("transcript")) }));
jest.mock("@lib/tickets/transcript.util", () => ({ hostTranscript: jest.fn(() => Promise.resolve("TOKEN")) }));
jest.mock("@database/repositories/ticketRepository", () => ({
	claimTicket: jest.fn(() => Promise.resolve(true)),
	createTicket: jest.fn(() => Promise.resolve({})),
	deleteTicket: jest.fn(() => Promise.resolve()),
	findOpenTicket: jest.fn(() => Promise.resolve(null)),
	setTicketLocked: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const HANDLER_ROLE = "300000000000000003";
const CHANNEL = "400000000000000009";
const BOT = "100000000000000009";

const setup: TicketSetupRecord = {
	guildId: GUILD,
	channelId: "400000000000000001",
	categoryId: "400000000000000005",
	transcriptChannelId: "400000000000000002",
	handlerRoleId: HANDLER_ROLE,
	everyoneRoleId: GUILD,
	description: "Press the button",
	buttonLabel: "Create ticket",
	buttonEmoji: "🎫",
	messageId: null,
	createdAt: new Date(),
	updatedAt: new Date(),
};

function ticket(overrides: Partial<TicketRecord> = {}): TicketRecord {
	return {
		guildId: GUILD,
		ownerId: OWNER,
		memberIds: [],
		ticketId: "0007",
		channelId: CHANNEL,
		isLocked: false,
		isClaimed: false,
		claimedById: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	};
}

const owner = { id: OWNER, username: "sam", toString: () => `<@${OWNER}>` } as unknown as User;
const moderator = {
	id: "100000000000000002",
	username: "kit",
	toString: () => "<@100000000000000002>",
} as unknown as User;

function ticketChannel() {
	return {
		id: CHANNEL,
		guild: { id: GUILD },
		viewable: true,
		send: jest.fn(() => Promise.resolve({})),
		delete: jest.fn(() => Promise.resolve()),
		permissionOverwrites: { edit: jest.fn(() => Promise.resolve()), delete: jest.fn(() => Promise.resolve()) },
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findOpenTicket).mockResolvedValue(null);
	jest.mocked(claimTicket).mockResolvedValue(true as never);
});

describe("openTicket", () => {
	function guildMaking(channel: ReturnType<typeof ticketChannel>) {
		const create = jest.fn(() => Promise.resolve(channel));
		const guild = {
			id: GUILD,
			client: { user: { id: BOT } },
			roles: { cache: new Collection([[HANDLER_ROLE, {}]]) },
			channels: { create, cache: new Collection([[CHANNEL, channel]]) },
		} as unknown as Guild;
		return { guild, create };
	}

	/** One open ticket per person, or a single member could fill the category. */
	it("refuses somebody who already has a ticket open, before making a channel", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket());
		const { guild, create } = guildMaking(ticketChannel());

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.alreadyExists);
		expect(create).not.toHaveBeenCalled();
	});

	it("opens another when the last ticket's channel has been deleted", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket({ channelId: "400000000000000099" }));
		const { guild, create } = guildMaking(ticketChannel());

		await openTicket(guild, setup, owner);

		expect(deleteTicket).toHaveBeenCalledWith("400000000000000099");
		expect(create).toHaveBeenCalledTimes(1);
	});

	it("opens another when the last one was made without letting the bot in", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket());
		const { guild, create } = guildMaking({ ...ticketChannel(), viewable: false });

		await openTicket(guild, setup, owner);

		expect(create).toHaveBeenCalledTimes(1);
	});

	it("lets itself into the channel as well as the owner", async () => {
		const { guild, create } = guildMaking(ticketChannel());

		await openTicket(guild, setup, owner);

		const [options] = create.mock.calls[0] as unknown as [{ permissionOverwrites: { id: string }[] }];
		expect(options.permissionOverwrites.map(({ id }) => id)).toEqual([GUILD, BOT, OWNER, HANDLER_ROLE]);
	});

	it("says what is wrong when the staff role has been deleted", async () => {
		const { guild, create } = guildMaking(ticketChannel());
		guild.roles.cache.clear();

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.staffRoleGone);
		expect(create).not.toHaveBeenCalled();
	});

	it("says the server is full when Discord allows it no more channels", async () => {
		const { guild, create } = guildMaking(ticketChannel());
		const code = RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached;
		create.mockRejectedValueOnce(new DiscordAPIError({ message: "Max", code }, code, 400, "POST", "u", {}));

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.noRoom);
	});

	/** Pings are off unless a message names them, so the staff role has to be named or a new ticket reaches nobody. */
	it("pings the person who opened it and the staff role, and nobody else", async () => {
		const channel = ticketChannel();
		const { guild } = guildMaking(channel);

		await openTicket(guild, setup, owner);

		expect(channel.send).toHaveBeenCalledWith(
			expect.objectContaining({ allowedMentions: { users: [OWNER], roles: [HANDLER_ROLE] } }),
		);
	});

	/** Two presses of Create ticket both passed the check before either was recorded, so one person got two channels. */
	it("makes one channel for a double press", async () => {
		const { guild, create } = guildMaking(ticketChannel());

		const results = await Promise.allSettled([openTicket(guild, setup, owner), openTicket(guild, setup, owner)]);

		expect(create).toHaveBeenCalledTimes(1);
		expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
	});

	/** A channel with no record behind it is one no button can close. */
	it("takes the channel down again when the ticket cannot be recorded", async () => {
		const channel = ticketChannel();
		const { guild } = guildMaking(channel);
		jest.mocked(createTicket).mockRejectedValueOnce(new Error("database is down"));

		await expect(openTicket(guild, setup, owner)).rejects.toThrow("database is down");
		expect(channel.delete).toHaveBeenCalled();
		expect(channel.send).not.toHaveBeenCalled();
	});

	/** The ticket stayed open with no buttons in it, and its owner was refused another. */
	it("leaves no ticket behind when its first message cannot be posted", async () => {
		const channel = ticketChannel();
		const { guild } = guildMaking(channel);
		jest.mocked(channel.send).mockRejectedValueOnce(new Error("Service Unavailable"));

		await expect(openTicket(guild, setup, owner)).rejects.toThrow("Service Unavailable");
		expect(channel.delete).toHaveBeenCalled();
		expect(deleteTicket).toHaveBeenCalledWith(channel.id);
	});

	it("keeps a long username inside Discord's 100-character channel name", async () => {
		const { guild, create } = guildMaking(ticketChannel());

		await openTicket(guild, setup, { ...owner, username: "x".repeat(150), toString: owner.toString } as User);

		expect((create.mock.calls[0] as unknown as [{ name: string }])[0].name).toHaveLength(100);
	});
});

describe("lockTicket", () => {
	it("refuses to lock what is already locked, or unlock what is open", async () => {
		const channel = ticketChannel() as unknown as TextChannel;

		await expect(lockTicket(channel, ticket({ isLocked: true }), true)).rejects.toThrow(strings.ticket.alreadyLocked);
		await expect(lockTicket(channel, ticket(), false)).rejects.toThrow(strings.ticket.alreadyUnlocked);
		expect(setTicketLocked).not.toHaveBeenCalled();
	});
});

describe("claimTicketFor", () => {
	/** The claim is conditional in the database, so two handlers pressing at once cannot both hold it. */
	it("names whoever already holds it when the claim loses, and never writes a mention of nobody", async () => {
		jest.mocked(claimTicket).mockResolvedValue(false as never);

		await expect(claimTicketFor(ticket({ claimedById: "100000000000000003" }), moderator.id)).rejects.toThrow(
			"<@100000000000000003>",
		);
		await expect(claimTicketFor(ticket(), moderator.id)).rejects.toThrow("Somebody else has just claimed");
	});
});

describe("closeTicket", () => {
	function clientWith(destination: unknown) {
		return createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(destination)) } } as never);
	}

	/** A transcript channel that has gone must not stop the ticket closing. */
	it("still closes when the transcript channel cannot be posted in", async () => {
		const channel = ticketChannel();

		await closeTicket(
			clientWith({ isTextBased: () => true, isSendable: () => false }),
			setup,
			ticket(),
			channel as unknown as TextChannel,
			moderator,
		);

		expect(drawFile).not.toHaveBeenCalled();
		expect(deleteTicket).toHaveBeenCalledWith(CHANNEL);
	});

	it("files a ticket once however many people press Close", async () => {
		const send = jest.fn(() => Promise.resolve());
		const client = clientWith({ isTextBased: () => true, isSendable: () => true, send });
		const close = () => closeTicket(client, setup, ticket(), ticketChannel() as unknown as TextChannel, moderator);

		const results = await Promise.allSettled([close(), close()]);

		expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
		expect(send).toHaveBeenCalledTimes(1);
	});

	/** The transcript renderer is loaded when a ticket first closes rather than at start-up, so closing has to reach it. */
	it("posts the ticket's transcript before closing it", async () => {
		const send = jest.fn(() => Promise.resolve());

		await closeTicket(
			clientWith({ isTextBased: () => true, isSendable: () => true, send }),
			setup,
			ticket(),
			ticketChannel() as unknown as TextChannel,
			moderator,
		);

		expect(drawFile).toHaveBeenCalled();
		expect(send).toHaveBeenCalledWith(expect.objectContaining({ files: ["transcript"] }));
		expect(deleteTicket).toHaveBeenCalledWith(CHANNEL);
	});

	/** A message the renderer could not read threw out of closing, so whoever wrote it kept the ticket open for ever. */
	it("still closes, and says there is no transcript, when it could not be made", async () => {
		jest.mocked(drawFile).mockRejectedValueOnce(new Error("Maximum call stack size exceeded"));
		const send = jest.fn((_payload: unknown) => Promise.resolve());

		await closeTicket(
			clientWith({ isTextBased: () => true, isSendable: () => true, send }),
			setup,
			ticket(),
			ticketChannel() as unknown as TextChannel,
			moderator,
		);

		expect(send).toHaveBeenCalledWith(expect.objectContaining({ files: [] }));
		expect(JSON.stringify(send.mock.calls[0]?.[0])).toContain("could not be made");
		expect(deleteTicket).toHaveBeenCalledWith(CHANNEL);
	});

	describe("with the dashboard on", () => {
		const BASE = "https://bot.example.com";
		const ownerUser = { username: "sam", send: jest.fn((_payload: unknown) => Promise.resolve()) };

		function hostingClient(send: jest.Mock) {
			const client = createMockClient({
				channels: {
					fetch: jest.fn(() => Promise.resolve({ isTextBased: () => true, isSendable: () => true, send })),
				},
				users: { cache: new Collection(), fetch: jest.fn(() => Promise.resolve(ownerUser)) },
			} as never);
			Object.assign(client.env, { DASHBOARD_ENABLED: true, DASHBOARD_BASE_URL: BASE });
			return client;
		}

		function close(client: ReturnType<typeof hostingClient>, stored: Partial<TicketSetupRecord> = {}) {
			const channel = { ...ticketChannel(), guild: { name: "Test Server" } };
			return closeTicket(
				client,
				{ ...setup, ...stored },
				ticket({ memberIds: [OWNER, "100000000000000005"] }),
				channel as unknown as TextChannel,
				moderator,
			);
		}

		function buttonUrl(payload: unknown): unknown {
			const parsed = payload as { components: { toJSON: () => { components: { url: string }[] } }[] };
			return parsed.components[0]?.toJSON().components[0]?.url;
		}

		/** A setup saved before hosted transcripts existed reads as hosted, so the link replaces the file. */
		it("posts a link to the hosted page instead of the file, recording who was added but not the opener twice", async () => {
			const send = jest.fn(() => Promise.resolve());
			await close(hostingClient(send));

			expect(hostTranscript).toHaveBeenCalledWith(
				expect.objectContaining({
					record: expect.objectContaining({ ownerName: "sam", memberIds: ["100000000000000005"] }),
				}),
			);
			expect(drawFile).not.toHaveBeenCalled();
			const payload = (send.mock.calls[0] as unknown[])[0];
			expect(buttonUrl(payload)).toBe(`${BASE}/t/TOKEN`);
			expect(payload).toMatchObject({ files: [] });
			expect(ownerUser.send).not.toHaveBeenCalled();
		});

		it("attaches the file as well in both mode, and sends the opener the link when asked", async () => {
			const send = jest.fn(() => Promise.resolve());
			await close(hostingClient(send), { transcriptMode: "both", dmOpener: true });

			expect(send).toHaveBeenCalledWith(expect.objectContaining({ files: ["transcript"] }));
			expect(buttonUrl(ownerUser.send.mock.calls[0]?.[0])).toBe(`${BASE}/t/TOKEN`);
		});

		/** A page too large to host, or a database that refused it, still leaves the server a transcript. */
		it("falls back to the file, with no button, when the page could not be hosted", async () => {
			const send = jest.fn(() => Promise.resolve());
			const client = hostingClient(send);
			const warn = jest.spyOn(client.logger, "warn");
			jest.mocked(hostTranscript).mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("down"));

			await close(client);
			await close(client);

			expect(send).toHaveBeenNthCalledWith(1, expect.objectContaining({ files: ["transcript"], components: [] }));
			expect(send).toHaveBeenNthCalledWith(2, expect.objectContaining({ files: ["transcript"], components: [] }));
			expect(warn).toHaveBeenCalledTimes(2);
		});

		it("hosts nothing when the server chose files", async () => {
			await close(hostingClient(jest.fn(() => Promise.resolve())), { transcriptMode: "file" });
			expect(hostTranscript).not.toHaveBeenCalled();
		});
	});
});

describe("readersOf", () => {
	it("names everybody who may open a hosted transcript", () => {
		expect(readersOf({ openerCanView: false, membersCanView: false })).toBe("Only staff");
		expect(readersOf({ openerCanView: true, membersCanView: false })).toBe("Staff and the person who opened it");
		expect(readersOf({ openerCanView: false, membersCanView: true })).toBe("Staff and people added to it");
		expect(readersOf({ openerCanView: true, membersCanView: true })).toBe(
			"Staff, the person who opened it and people added to it",
		);
	});
});

describe("requireTranscriptPostable", () => {
	const silent = {
		isTextBased: () => true,
		isDMBased: () => false,
		isThread: () => false,
		guild: { members: { me: {} } },
		permissionsFor: () => new PermissionsBitField(),
	};
	const check = (destination: unknown, dashboard: boolean) =>
		requireTranscriptPostable(
			createMockClient({
				channels: { fetch: jest.fn(() => Promise.resolve(destination)) },
				env: { DASHBOARD_ENABLED: dashboard },
			} as never),
			setup,
		);

	it("keeps a ticket open while its transcript file has nowhere to go", async () => {
		await expect(check(silent, false)).rejects.toThrow(UserFacingError);
	});

	it("lets it close when the channel is gone, or when the transcript is a hosted page", async () => {
		await expect(check(null, false)).resolves.toBeUndefined();
		await expect(check(silent, true)).resolves.toBeUndefined();
	});
});
