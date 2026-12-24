import { PermissionFlagsBits, PermissionsBitField, type Role } from "discord.js";
import ticket from "@commands/tickets/ticket.command";
import { dispatch } from "@core/command";
import { getTicketSetup, saveTicketSetup, saveTranscriptSettings } from "@database/repositories/ticketRepository";
import {
	createMockClient,
	createMockGuild,
	createMockInteraction,
	type MockOptions,
	mockCollection,
} from "@tests/helpers/mocks";

beforeEach(() => jest.clearAllMocks());

jest.mock("@database/repositories/ticketRepository", () => ({
	getTicketSetup: jest.fn(() => Promise.resolve(null)),
	saveTicketSetup: jest.fn(() => Promise.resolve({})),
	saveTranscriptSettings: jest.fn(() => Promise.resolve()),
}));

const QUIET = { id: "300000000000000004", name: "Staff", mentionable: false } as Role;

function settingUp(granted: bigint[]): Promise<void> {
	const guild = createMockGuild();
	const interaction = createMockInteraction({
		subcommand: "setup",
		options: { "staff-role": QUIET },
		overrides: {
			guild: { ...guild, roles: { ...guild.roles, cache: mockCollection([[QUIET.id, QUIET]]) } },
			memberPermissions: new PermissionsBitField(granted),
		} as never,
	});

	return dispatch(interaction, ticket, createMockClient());
}

/** Every ticket that opens pings the staff role, so Manage Server alone could ping a role nobody may ping. */
it("takes a staff role members cannot ping only from somebody with Mention Everyone, unless it already is", async () => {
	await expect(settingUp([PermissionFlagsBits.ManageGuild])).rejects.toThrow(/Mention Everyone/);

	jest.mocked(getTicketSetup).mockResolvedValue({ handlerRoleId: QUIET.id } as never);
	await expect(settingUp([PermissionFlagsBits.ManageGuild])).rejects.toThrow(/channel I can post the panel in/);
	expect(saveTicketSetup).not.toHaveBeenCalled();
});

/** Anybody may now see /ticket so staff can run add and remove; the setup itself must still ask for Manage Server. */
it("asks for Manage Server on setup, status, disable and transcripts, and leaves add and remove to the staff role", () => {
	const asks = Object.fromEntries(
		(ticket.subcommands ?? []).map((sub) => [
			sub.name,
			sub.permissions?.includes(PermissionFlagsBits.ManageGuild) === true,
		]),
	);

	expect(asks).toEqual({ setup: true, status: true, disable: true, transcripts: true, add: false, remove: false });
	expect(ticket.permissions).toBeUndefined();
});

it("refuses /ticket add naming neither a member nor a role, before reading anything", async () => {
	const interaction = createMockInteraction({ subcommand: "add", overrides: { member: { guild: {} } } as never });

	await expect(dispatch(interaction, ticket, createMockClient())).rejects.toThrow("Name a member, a role, or both.");
	expect(getTicketSetup).not.toHaveBeenCalled();
});

describe("/ticket transcripts", () => {
	function running(options: MockOptions) {
		const guild = { ...createMockGuild(), client: { env: { DASHBOARD_ENABLED: true } } };
		const interaction = createMockInteraction({
			subcommand: "transcripts",
			options,
			overrides: {
				guild,
				memberPermissions: new PermissionsBitField([PermissionFlagsBits.ManageGuild]),
			} as never,
		});
		return { interaction, done: dispatch(interaction, ticket, createMockClient()) };
	}

	it("shows the settings without writing anything when nothing was chosen", async () => {
		jest.mocked(getTicketSetup).mockResolvedValue({ handlerRoleId: QUIET.id } as never);
		const { interaction, done } = running({});
		await done;

		expect(saveTranscriptSettings).not.toHaveBeenCalled();
		expect(JSON.stringify(jest.mocked(interaction.reply).mock.calls)).toMatch(/"Kept for","value":"90 days"/);
	});

	it("saves only what was chosen", async () => {
		jest.mocked(getTicketSetup).mockResolvedValue({ handlerRoleId: QUIET.id, copyImages: false } as never);
		await running({ "keep-days": 30, "dm-opener": true }).done;

		expect(saveTranscriptSettings).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({ keepDays: 30, dmOpener: true, copyImages: false, transcriptMode: "hosted" }),
		);
	});

	it("refuses before tickets are set up", async () => {
		jest.mocked(getTicketSetup).mockResolvedValue(null);
		await expect(running({}).done).rejects.toThrow(/not set up/);
	});
});
