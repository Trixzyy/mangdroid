import { type Guild, type GuildMember, type Role, type TextChannel, type User } from "discord.js";
import { TICKET } from "@config/constants";
import { type TicketRecord } from "@database/models/tickets.schema";
import {
	addTicketMember,
	addTicketRole,
	getTicketByChannel,
	getTicketSetup,
	removeTicketMember,
	removeTicketRole,
} from "@database/repositories/ticketRepository";
import {
	addedTo,
	changeFromPicks,
	changeTicketPeople,
	onTicketLine,
	peopleOutcomeText,
	ticketForStaff,
	ticketPeoplePanel,
	ticketRoleProblem,
} from "@lib/tickets/ticketMembers.util";

jest.mock("@database/repositories/ticketRepository", () => ({
	addTicketMember: jest.fn(() => Promise.resolve()),
	addTicketRole: jest.fn(() => Promise.resolve()),
	getTicketByChannel: jest.fn(() => Promise.resolve(null)),
	getTicketSetup: jest.fn(() => Promise.resolve(null)),
	removeTicketMember: jest.fn(() => Promise.resolve()),
	removeTicketRole: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const GUEST = "100000000000000005";
const STAFF = "300000000000000003";
const HELPERS = "300000000000000004";
const CHANNEL = "400000000000000009";
const setup = { handlerRoleId: STAFF };

function ticket(overrides: Partial<TicketRecord> = {}): TicketRecord {
	return {
		guildId: GUILD,
		ownerId: OWNER,
		memberIds: [OWNER],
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

const user = (id: string, bot = false) => ({ id, bot }) as unknown as User;
const role = (id: string, position = 1, managed = false) =>
	({ id, name: `role-${id}`, position, managed }) as unknown as Role;
const guild = { id: GUILD, ownerId: "100000000000000099" } as unknown as Guild;
const actor = (highest = 10) =>
	({ id: "100000000000000002", roles: { highest: { position: highest } } }) as unknown as GuildMember;

function ticketChannel() {
	return {
		id: CHANNEL,
		guild,
		client: { logger: { debug: jest.fn() } },
		permissionOverwrites: { edit: jest.fn(() => Promise.resolve()), delete: jest.fn(() => Promise.resolve()) },
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getTicketByChannel).mockResolvedValue(null);
});

describe("addedTo and onTicketLine", () => {
	/** The opener is stored in memberIds, and a ticket from before roles could be added has no roleIds at all. */
	it("leaves the opener out of the added people and reads a missing role list as empty", () => {
		expect(addedTo(ticket({ memberIds: [OWNER, GUEST] }))).toEqual({ userIds: [GUEST], roleIds: [] });
	});

	it("names the opener and the staff role first, then everybody added", () => {
		expect(onTicketLine(ticket({ memberIds: [OWNER, GUEST], roleIds: [HELPERS] }), setup)).toBe(
			`**On this ticket:** <@${OWNER}>, <@&${STAFF}>, <@${GUEST}>, <@&${HELPERS}>`,
		);
	});
});

describe("ticketRoleProblem", () => {
	it("refuses @everyone, an app's role and a role at or above the person adding it, and the owner may add any", () => {
		const problems = [
			ticketRoleProblem(role(GUILD), actor(), guild),
			ticketRoleProblem(role(HELPERS, 1, true), actor(), guild),
			ticketRoleProblem(role(HELPERS, 10), actor(10), guild),
			ticketRoleProblem(role(HELPERS, 5), actor(10), guild),
			ticketRoleProblem(role(HELPERS, 50), { ...actor(1), id: guild.ownerId } as GuildMember, guild),
		];
		expect(problems.map((problem) => problem !== null)).toEqual([true, true, true, false, false]);
	});
});

describe("changeFromPicks", () => {
	it("adds what is newly ticked, removes what was unticked, and ignores the opener and the staff role", () => {
		const current = ticket({ memberIds: [OWNER, GUEST], roleIds: [HELPERS] });
		const fresh = user("100000000000000006");

		const change = changeFromPicks(current, setup, [user(OWNER), fresh], [role(STAFF)]);

		expect(change.addUsers).toEqual([fresh]);
		expect(change.removeUserIds).toEqual([GUEST]);
		expect(change.addRoles).toEqual([]);
		expect(change.removeRoleIds).toEqual([HELPERS]);
	});
});

describe("changeTicketPeople", () => {
	it("lets a member and a role into the channel and records both", async () => {
		const channel = ticketChannel();

		const outcome = await changeTicketPeople(channel as unknown as TextChannel, ticket(), setup, actor(), {
			addUsers: [user(GUEST)],
			addRoles: [role(HELPERS)],
		});

		expect(channel.permissionOverwrites.edit).toHaveBeenCalledWith(
			GUEST,
			expect.objectContaining({ ViewChannel: true }),
		);
		expect(channel.permissionOverwrites.edit).toHaveBeenCalledWith(
			HELPERS,
			expect.objectContaining({ ViewChannel: true }),
		);
		expect(addTicketMember).toHaveBeenCalledWith(CHANNEL, GUEST);
		expect(addTicketRole).toHaveBeenCalledWith(CHANNEL, HELPERS);
		expect(outcome.added).toEqual([`<@${GUEST}>`, `<@&${HELPERS}>`]);
		expect(outcome.refused).toEqual([]);
	});

	/** Taking the opener or the staff role off would lock the person asking for help, or staff, out of the ticket. */
	it("never takes the opener or the staff role off, and says why", async () => {
		const channel = ticketChannel();

		const outcome = await changeTicketPeople(channel as unknown as TextChannel, ticket(), setup, actor(), {
			removeUserIds: [OWNER],
			removeRoleIds: [STAFF],
		});

		expect(channel.permissionOverwrites.delete).not.toHaveBeenCalled();
		expect(outcome.refused).toHaveLength(2);
	});

	it("takes somebody added off again, and touches nobody who was never on it", async () => {
		const channel = ticketChannel();

		const outcome = await changeTicketPeople(
			channel as unknown as TextChannel,
			ticket({ memberIds: [OWNER, GUEST], roleIds: [HELPERS] }),
			setup,
			actor(),
			{ removeUserIds: [GUEST, "100000000000000077"], removeRoleIds: [HELPERS] },
		);

		expect(channel.permissionOverwrites.delete).toHaveBeenCalledTimes(2);
		expect(removeTicketMember).toHaveBeenCalledWith(CHANNEL, GUEST);
		expect(removeTicketRole).toHaveBeenCalledWith(CHANNEL, HELPERS);
		expect(outcome.removed).toHaveLength(2);
	});

	it("refuses bots, roles out of reach and anything past the cap, and still applies the rest", async () => {
		const channel = ticketChannel();
		const full = Array.from(
			{ length: TICKET.maxAdded - 1 },
			(_, index) => `1000000000000001${String(index).padStart(2, "0")}`,
		);

		const outcome = await changeTicketPeople(
			channel as unknown as TextChannel,
			ticket({ memberIds: [OWNER, ...full] }),
			setup,
			actor(),
			{
				addUsers: [user("100000000000000088", true), user(GUEST), user("100000000000000066")],
				addRoles: [role(GUILD)],
			},
		);

		expect(outcome.added).toEqual([`<@${GUEST}>`]);
		expect(outcome.refused).toEqual([
			expect.stringContaining("is a bot"),
			expect.stringContaining(`at most ${TICKET.maxAdded}`),
			expect.stringContaining("@everyone"),
		]);
	});

	it("reports a change Discord refused instead of failing the rest", async () => {
		const channel = ticketChannel();
		channel.permissionOverwrites.edit.mockRejectedValueOnce(new Error("Missing Permissions"));

		const outcome = await changeTicketPeople(channel as unknown as TextChannel, ticket(), setup, actor(), {
			addUsers: [user(GUEST), user("100000000000000006")],
		});

		expect(addTicketMember).toHaveBeenCalledTimes(1);
		expect(outcome.refused).toEqual([expect.stringContaining(`<@${GUEST}>`)]);
	});
});

describe("peopleOutcomeText", () => {
	it("says nothing changed when nothing did, and leaves the line out when the panel shows it", () => {
		const outcome = { ticket: ticket(), added: [], removed: [], refused: [] };
		expect(peopleOutcomeText(outcome, setup)).toContain("Nothing changed.");
		expect(peopleOutcomeText(outcome, setup, false)).not.toContain("On this ticket");
	});
});

describe("ticketPeoplePanel", () => {
	/** The select is the list: whoever is pre-ticked is on the ticket, so emptying it must be possible. */
	it("pre-ticks everybody added, allows none, and pings nobody", () => {
		const panel = ticketPeoplePanel(ticket({ memberIds: [OWNER, GUEST], roleIds: [HELPERS] }), setup);
		const menu = (
			panel.components?.[0] as unknown as { components: { toJSON(): Record<string, unknown> }[] }
		).components[0]?.toJSON();

		expect(menu).toMatchObject({
			min_values: 0,
			max_values: TICKET.maxAdded,
			default_values: [
				{ id: GUEST, type: "user" },
				{ id: HELPERS, type: "role" },
			],
		});
		expect(panel.allowedMentions).toEqual({ parse: [] });
	});
});

describe("ticketForStaff", () => {
	const member = (roles: string[]) => ({ roles: { cache: new Set(roles) } }) as unknown as GuildMember;

	it("refuses outside a ticket and anybody without the staff role", async () => {
		jest.mocked(getTicketSetup).mockResolvedValue({ handlerRoleId: STAFF } as never);

		await expect(ticketForStaff(guild, CHANNEL, member([STAFF]))).rejects.toThrow("inside a ticket");

		jest.mocked(getTicketByChannel).mockResolvedValue(ticket());
		await expect(ticketForStaff(guild, CHANNEL, member([]))).rejects.toThrow(`<@&${STAFF}>`);
		await expect(ticketForStaff(guild, CHANNEL, member([STAFF]))).resolves.toMatchObject({
			ticket: { channelId: CHANNEL },
		});
	});

	it("refuses when tickets are not set up", async () => {
		jest.mocked(getTicketSetup).mockResolvedValue(null);
		await expect(ticketForStaff(guild, CHANNEL, member([STAFF]))).rejects.toThrow("not set up");
	});
});
