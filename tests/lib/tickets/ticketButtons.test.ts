import { ChannelType } from "discord.js";
import ticket from "@buttons/ticket";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { changeTicketPeople, openTicket } from "@lib/tickets";
import { createMockGuild, createMockMember, mockCollection, USER_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/ticketRepository", () => ({
	getTicketSetup: jest.fn(() => Promise.resolve({ handlerRoleId: "600000000000000099" })),
	getTicketByChannel: jest.fn(() => Promise.resolve({ ownerId: USER_ID })),
}));
jest.mock("@lib/tickets", () => ({
	...jest.requireActual<object>("@lib/tickets"),
	changeTicketPeople: jest.fn(),
	requireTranscriptPostable: jest.fn(() => Promise.resolve()),
	ticketClosing: jest.fn(() => false),
	openTicket: jest.fn(() => Promise.resolve({ toString: () => "<#500000000000000099>" })),
}));
jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));

/** Anybody may press the panel, so it passes what every open control does: the pause, the blacklist and `/ticket`'s switch. */
describe("the ticket panel's open button", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	const press = () => ({
		guild: createMockGuild(),
		user: { id: USER_ID },
		locale: "en-GB",
		isButton: () => true,
		deferReply: jest.fn(() => Promise.resolve()),
		editReply: jest.fn(() => Promise.resolve()),
	});

	it("opens nothing for somebody an open control refuses", async () => {
		jest.mocked(checkOpenControl).mockResolvedValueOnce("You are blocked from using this bot.");
		const pressed = press();

		await expect(
			ticket.run(pressed as never, { client: {} as never, action: "open", args: [] }),
		).rejects.toBeInstanceOf(UserFacingError);
		expect(openTicket).not.toHaveBeenCalled();
		expect(checkOpenControl).toHaveBeenCalledWith({}, expect.objectContaining({ userId: USER_ID }), "ticket");
	});

	it("opens a ticket for anybody else", async () => {
		await ticket.run(press() as never, { client: {} as never, action: "open", args: [] });

		expect(openTicket).toHaveBeenCalledTimes(1);
	});
});

/** The member picker is staff's; a ticket's owner, or somebody whose staff role was taken, must not add people. */
it("asks for the staff role when a member is picked, not only when the picker opened", async () => {
	const owner = createMockMember({ roles: { cache: mockCollection() } } as never);
	const guild = createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(owner)) } } as never);
	const picked = {
		guild,
		user: { id: USER_ID },
		channelId: "500000000000000005",
		channel: { type: ChannelType.GuildText },
		users: mockCollection(),
		roles: mockCollection(),
		isMentionableSelectMenu: () => true,
		update: jest.fn(),
	};

	await expect(ticket.run(picked as never, { client: {} as never, action: "people", args: [] })).rejects.toBeInstanceOf(
		UserFacingError,
	);
	expect(changeTicketPeople).not.toHaveBeenCalled();
});
