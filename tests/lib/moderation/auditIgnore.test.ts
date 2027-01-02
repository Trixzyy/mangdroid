import { ChannelType, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import auditIgnore from "@buttons/auditIgnore";
import { UserFacingError } from "@core/errors";
import { getAuditIgnored, getAuditLogConfig, setAuditIgnored } from "@database/repositories/auditLogRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { ignorableChannels } from "@lib/discord/ignoredChannels.util";
import { leavesOut, readAuditIgnored, withHiddenIgnored } from "@lib/moderation/auditIgnore.util";
import { auditIgnorePanel } from "@lib/moderation/auditIgnorePanel.util";
import { auditIgnoredOf } from "@testify/shared";
import { idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/auditLogRepository", () => ({
	getAuditIgnored: jest.fn(),
	getAuditLogConfig: jest.fn(),
	setAuditIgnored: jest.fn(),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const OWNER = "100000000000000001";
const GENERAL = "400000000000000001";
const STAFF = "400000000000000002";
const STAFF_CHAT = "400000000000000003";
const THREAD = "400000000000000004";
const VOICE = "400000000000000005";
const SECRET = "400000000000000006";
const GONE = "400000000000000009";

function channel(id: string, name: string, type: ChannelType, parent: { id: string } | null, position = 0) {
	return {
		id,
		name,
		type,
		position,
		parent,
		parentId: parent?.id ?? null,
		isTextBased: () => type === ChannelType.GuildText,
		guild: { members: { me: null } },
		isThread: () => type === ChannelType.PublicThread,
		permissionsFor: () => new PermissionsBitField(id === SECRET ? 0n : PermissionFlagsBits.ViewChannel),
	};
}

const staff = channel(STAFF, "Staff", ChannelType.GuildCategory, null);
const staffChat = channel(STAFF_CHAT, "staff-chat", ChannelType.GuildText, staff, 2);
const guild = {
	id: "900000000000000001",
	members: { me: null },
	channels: {
		cache: new Map(
			[
				channel(VOICE, "Lounge", ChannelType.GuildVoice, staff, 0),
				staffChat,
				staff,
				channel(THREAD, "a-thread", ChannelType.PublicThread, staffChat),
				channel(SECRET, "secret", ChannelType.GuildText, null, 1),
				channel(GENERAL, "general", ChannelType.GuildText, null, 3),
			].map((each) => [each.id, each]),
		),
	},
} as never;
const reader = {} as never;

const ignored = jest.mocked(getAuditIgnored);

beforeEach(() => {
	jest.clearAllMocks();
});

describe("what an ignored channel leaves out", () => {
	it("covers the channel, the threads in it, and everything in an ignored category", () => {
		expect([
			leavesOut([STAFF_CHAT], guild, [STAFF_CHAT]),
			leavesOut([STAFF_CHAT], guild, [THREAD]),
			leavesOut([STAFF], guild, [STAFF_CHAT]),
			leavesOut([STAFF], guild, [THREAD]),
			leavesOut([STAFF], guild, [GENERAL]),
			leavesOut([], guild, [GENERAL]),
		]).toEqual([true, true, true, true, false, false]);
	});

	/** Hiding a move because one end is ignored would lose somebody arriving in a watched channel. */
	it("keeps a voice move that touches a watched channel, and an entry that names no channel", () => {
		expect([
			leavesOut([VOICE], guild, [VOICE, GENERAL]),
			leavesOut([VOICE], guild, [null, VOICE]),
			leavesOut([VOICE], guild, []),
			leavesOut([VOICE], guild, [null]),
		]).toEqual([false, true, false, false]);
	});

	it("reads a record from before the list, or one edited by hand, safely", () => {
		expect(auditIgnoredOf(undefined)).toEqual([]);
		expect(auditIgnoredOf([GENERAL, GENERAL, "nope", 5])).toEqual([GENERAL]);
	});
});

describe("what the dashboard offers", () => {
	it("lists categories above their channels, without threads or what the reader cannot see", () => {
		expect(ignorableChannels(guild, reader).map((each) => each.name)).toEqual([
			"general",
			"Staff",
			"staff-chat",
			"Lounge",
		]);
	});

	it("counts a hidden ignored channel, keeps it through a write, and forgets a deleted one", async () => {
		ignored.mockResolvedValue([SECRET, GENERAL, GONE]);

		expect(await readAuditIgnored(guild, reader)).toMatchObject({ available: true, channelIds: [GENERAL], hidden: 1 });
		expect(await withHiddenIgnored(guild, reader, [STAFF])).toEqual([SECRET, STAFF]);
	});
});

describe("the ignored channels panel", () => {
	it("says what is not watched, and puts the presser last in every id", () => {
		const panel = auditIgnorePanel({ available: true, channelIds: [GENERAL] }, OWNER);

		expect(textOf(panel)).toContain(`Not watching <#${GENERAL}>`);
		expect(idsOf(panel).every((id) => id.endsWith(`:${OWNER}`))).toBe(true);
		expect(textOf(auditIgnorePanel({ available: true, channelIds: [] }, OWNER))).toContain("Every channel is watched");
		expect(textOf(auditIgnorePanel({ available: false, channelIds: [] }, OWNER))).toContain("Turn audit logging on");
	});

	function pressed(values: string[] = [], permissions = [PermissionFlagsBits.ManageGuild]) {
		return {
			guild,
			user: { id: OWNER, username: "someone" },
			memberPermissions: new PermissionsBitField(permissions),
			inCachedGuild: () => true,
			isMessageComponent: () => true,
			isChannelSelectMenu: () => true,
			isModalSubmit: () => false,
			values,
			update: jest.fn((_panel: unknown) => Promise.resolve()),
		};
	}
	const context = (action: string) => ({
		client: { env: { DASHBOARD_ENABLED: false } } as never,
		action,
		args: [OWNER],
	});

	it("refuses anybody without Manage Server, before anything changes", async () => {
		await expect(auditIgnore.run(pressed([GENERAL], []) as never, context("channels"))).rejects.toThrow(
			UserFacingError,
		);
		expect(setAuditIgnored).not.toHaveBeenCalled();
	});

	it("saves a pick, records it, and shows it", async () => {
		ignored.mockResolvedValueOnce([]).mockResolvedValueOnce([GENERAL]);
		jest.mocked(setAuditIgnored).mockResolvedValue([GENERAL]);
		const press = pressed([GENERAL]);

		await auditIgnore.run(press as never, context("channels"));

		expect(setAuditIgnored).toHaveBeenCalledWith("900000000000000001", [GENERAL]);
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "audit-log.ignored" }));
		expect(textOf(press.update.mock.calls[0]?.[0] as never)).toContain(`Not watching <#${GENERAL}>`);
	});

	it("records nothing when the pick changed nothing", async () => {
		ignored.mockResolvedValue([GENERAL]);
		jest.mocked(setAuditIgnored).mockResolvedValue([GENERAL]);

		await auditIgnore.run(pressed([GENERAL]) as never, context("channels"));

		expect(recordAudit).not.toHaveBeenCalled();
	});

	it("goes back to the audit log panel, which names what is ignored", async () => {
		jest.mocked(getAuditLogConfig).mockResolvedValue({
			channelId: GENERAL,
			enabledLogs: ["all"],
			routes: [],
			ignoredChannelIds: [STAFF],
		} as never);
		ignored.mockResolvedValueOnce([STAFF]);
		const press = pressed();

		await auditIgnore.run(press as never, context("back"));

		expect(textOf(press.update.mock.calls[0]?.[0] as never)).toContain(`Not watching <#${STAFF}>`);
	});
});
