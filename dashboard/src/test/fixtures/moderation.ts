import {
	type AntiNukeHealth,
	type AntiNukeOverview,
	WORD_FILTER_DEFAULTS,
	type WordFilterSettings,
	type AppealRow,
	type AppealSettings,
	type AuditIgnoredResponse,
	AUDIT_EVENTS,
	type AuditLogConfigResponse,
	AUDIT_MEDIA_DEFAULTS,
	type AuditMediaResponse,
	type AuditLogTestResult,
	type AutomodRules,
	type BanPage,
	type CasePage,
	type CaseSettings,
	type ChannelToolList,
	type DirectoryPage,
	type GuildWarningsPage,
	type InviteOverview,
	type MemberDetail,
	type MemberMatch,
	type MemberRoles,
	type ModmailConversations,
	type ModmailSettings,
	type OwnAppeals,
	type Paged,
	type RaidOverview,
	type StaffOverview,
	type ServerChangesPage,
	type WarnLadder,
	type WarningAdded,
} from "@testify/shared";
import { giftChoices } from "@/test/fixtures/gifts";

export const auditLogConfig: AuditLogConfigResponse = {
	enabled: true,
	channelId: "400000000000000001",
	events: ["messageDelete", "banAdd"],
	all: false,
	routes: [],
	problems: [],
	namesActor: true,
};

/** Members in a channel the bot cannot post in, joins in one that has been deleted, and the rest on the main channel. */
export const splitAuditLog: AuditLogConfigResponse = {
	enabled: true,
	channelId: "400000000000000001",
	events: [...AUDIT_EVENTS],
	all: true,
	routes: [
		{ scope: "Members", channelId: "400000000000000002" },
		{ scope: "memberJoin", channelId: "400000000000000099" },
	],
	problems: [
		{ channelId: "400000000000000002", gone: false, missing: ["SendMessages", "EmbedLinks"] },
		{ channelId: "400000000000000099", gone: true, missing: [] },
	],
	namesActor: false,
};

export const auditLogTest: AuditLogTestResult = {
	results: [
		{ channelId: "400000000000000001", delivered: true, reason: null },
		{ channelId: "400000000000000002", delivered: false, reason: "I need these permissions there: Send Messages" },
	],
};

export const auditIgnored: AuditIgnoredResponse = {
	available: true,
	channelIds: [],
	hidden: 0,
	channels: [
		{ id: "400000000000000001", name: "general", category: false, parentId: null },
		{ id: "400000000000000010", name: "Staff", category: true, parentId: null },
		{ id: "400000000000000011", name: "staff-chat", category: false, parentId: "400000000000000010" },
	],
};

export const auditMedia: AuditMediaResponse = {
	available: true,
	media: AUDIT_MEDIA_DEFAULTS,
	uploadMb: 10,
	hostAllows: true,
};

export const automodRules: AutomodRules = {
	canManage: true,
	rules: [
		{
			id: "500000000000000001",
			name: "Block spam",
			enabled: true,
			preset: "spam",
			trigger: "Spam",
			actions: ["block"],
			fromBot: true,
		},
		{
			id: "500000000000000002",
			name: "Server rules",
			enabled: false,
			preset: null,
			trigger: "Something else",
			actions: ["alert"],
			fromBot: false,
		},
	],
};

export const memberDetail: MemberDetail = {
	userId: "100000000000000002",
	displayName: "kate",
	username: "kate",
	avatarUrl: null,
	inGuild: true,
	isBot: false,
	joinedAt: "2026-01-04T00:00:00.000Z",
	nickname: null,
	timedOutUntil: null,
	roles: [{ id: "300000000000000001", name: "Regulars", colour: "#7c5cff" }],
	economy: { wallet: 5_000, bank: 120, total: 5_120, rank: 2, prestige: 1, achievements: { earned: 3, total: 17 } },
	gifts: giftChoices.map((choice) => (choice.kind === "pet" ? { ...choice, blocked: "hasPet" as const } : choice)),
	levels: { level: 12, xp: 4_800, rank: 3 },
	warnings: [
		{
			id: "a1b2c3d4",
			reason: "Spamming in general",
			byId: "100000000000000001",
			byTag: "someone",
			at: "2026-08-01T12:00:00.000Z",
			edited: false,
			step: { action: "timeout", minutes: 10 },
			stepProblem: null,
			expired: false,
		},
	],
	softban: null,
	invite: {
		memberId: "100000000000000002",
		memberName: "kate",
		inviterId: "100000000000000001",
		inviterName: "kermit",
		code: "abc123",
		vanity: false,
		joinedAt: "2026-01-04T00:00:00.000Z",
		leftAt: null,
	},
	moderationProblem: null,
};

export const warnLadder: WarnLadder = {
	steps: [{ action: "warn" }, { action: "timeout", minutes: 10 }, { action: "kick" }, { action: "ban" }],
	expireAfterDays: null,
};

export const guildWarnings: GuildWarningsPage = {
	items: [
		{
			id: "a1b2c3d4",
			userId: "100000000000000002",
			username: "kate",
			reason: "Spamming in general",
			byId: "100000000000000001",
			byTag: "someone",
			at: "2026-08-01T12:00:00.000Z",
			edited: false,
			step: { action: "timeout", minutes: 10 },
			stepProblem: null,
			expired: false,
		},
	],
	total: 1,
	page: 1,
	perPage: 20,
};

export const warningAdded: WarningAdded = {
	warning: guildWarnings.items[0]!,
	outcome: { count: 2, step: { action: "timeout", minutes: 10 }, problem: null },
};

export const memberMatches: MemberMatch[] = [
	{ userId: "100000000000000002", displayName: "kate", username: "kate", avatarUrl: null },
];

export const serverChanges: ServerChangesPage = {
	items: [
		{
			id: "a1",
			source: "discord",
			at: "2026-09-27T11:00:00.000Z",
			actorId: "100000000000000002",
			actorTag: "mod",
			kind: "member",
			verb: "banned",
			summary: null,
			target: "marcus",
			reason: "Spamming invites",
			restore: null,
		},
		{
			id: "d1",
			source: "dashboard",
			at: "2026-09-27T10:00:00.000Z",
			actorId: "100000000000000001",
			actorTag: "kate",
			kind: "settings",
			verb: "updated",
			summary: "Turned levelling on",
			target: null,
			reason: null,
			restore: { action: "levelling.update", put: { enabled: false }, expect: { enabled: true } },
		},
	],
	total: 2,
	page: 1,
	perPage: 25,
	discordReadable: true,
	discordWithheld: false,
	moderationWithheld: false,
	truncated: false,
};

export const caseSettings: CaseSettings = {
	logChannelId: "400000000000000001",
	canSend: true,
	outside: true,
	canReadAudit: true,
};

export const memberRoles: MemberRoles = {
	roles: [
		{ id: "300000000000000001", name: "Regulars", colour: "#7c5cff", held: true },
		{ id: "300000000000000002", name: "Artists", colour: null, held: false },
	],
};

export const channelTools: ChannelToolList = {
	channels: [
		{
			id: "400000000000000001",
			name: "general",
			category: "Chat",
			locked: false,
			slowmodeSeconds: 0,
			canLock: true,
			canSlow: true,
		},
		{
			id: "400000000000000006",
			name: "memes",
			category: "Chat",
			locked: true,
			slowmodeSeconds: 30,
			canLock: true,
			canSlow: true,
		},
	],
};

export const banPage: BanPage = {
	readable: true,
	items: [
		{
			userId: "100000000000000007",
			username: "spammer",
			avatarUrl: null,
			reason: "Posting invite links",
			softbanEndsAt: null,
		},
		{
			userId: "100000000000000008",
			username: "cooling-off",
			avatarUrl: null,
			reason: "Softban",
			softbanEndsAt: "2026-11-01T12:00:00.000Z",
		},
	],
	total: 2,
	page: 1,
	perPage: 25,
	truncated: false,
};

export const raidOverview: RaidOverview = {
	enabled: true,
	alertChannelId: "400000000000000001",
	pingRoleId: null,
	minAccountAgeMinutes: 10080,
	spikeJoins: 10,
	spikeMinutes: 1,
	canSend: true,
	canHold: true,
	canPing: true,
};

export const staffOverview: StaffOverview = {
	enabled: true,
	levels: { helper: [], moderator: ["300000000000000002"], senior: [], admin: [] },
	actions: {
		warn: "helper",
		timeout: "helper",
		cases: "helper",
		purge: "moderator",
		nickname: "moderator",
		kick: "moderator",
		lock: "moderator",
		slowmode: "moderator",
		ban: "senior",
		unban: "senior",
		softban: "senior",
		roles: "admin",
	},
	limits: { ban: 3, kick: 5, softban: 3, timeout: 10, roles: 10 },
	requestChannelId: null,
	aboveBot: [],
	stillHolding: [{ roleId: "300000000000000002", permissions: ["BanMembers"] }],
	suspended: [{ userId: "100000000000000004", username: "rook", at: "2026-12-06T12:00:00.000Z" }],
};

export const antiNukeOverview: AntiNukeOverview = {
	enabled: true,
	tier: "balanced",
	alertChannelId: null,
	trustedUserIds: ["100000000000000003"],
	trustedRoleIds: [],
	autoUndo: false,
	alarmUntil: null,
	botMissing: [],
	incidents: [
		{
			id: "a".repeat(24),
			executorId: "100000000000000005",
			executorName: "rogue",
			detail: "banned a member",
			status: "contained",
			at: "2026-12-06T12:00:00.000Z",
			counts: { ban: 5, channel: 1 },
			undoneByName: null,
			result: [],
		},
	],
};

export const antiNukeHealth: AntiNukeHealth = {
	worst: "bad",
	checks: [
		{ key: "botRole", level: "bad", roleIds: ["300000000000000003"], permissions: [], hidden: [] },
		{ key: "botPermissions", level: "ok", roleIds: [], permissions: [], hidden: [] },
		{ key: "watchdog", level: "ok", roleIds: [], permissions: [], hidden: [] },
		{ key: "alerts", level: "warn", roleIds: [], permissions: [], hidden: [] },
		{ key: "everyone", level: "ok", roleIds: [], permissions: [], hidden: [] },
		{ key: "staff", level: "ok", roleIds: [], permissions: [], hidden: [] },
		{ key: "powerfulRoles", level: "info", roleIds: [], permissions: [], hidden: [] },
		{
			key: "commandsHidden",
			level: "warn",
			roleIds: [],
			permissions: [],
			hidden: [{ roleId: "300000000000000002", commands: ["ban", "kick"] }],
		},
	],
};

export const casePage: CasePage = {
	items: [
		{
			number: 2,
			action: "softban",
			userId: "100000000000000002",
			username: "kit",
			moderatorId: "100000000000000001",
			moderatorName: "sam",
			reason: "Raiding",
			durationMs: 7 * 24 * 60 * 60 * 1_000,
			dm: "closed",
			source: "bot",
			at: "2026-10-24T18:00:00.000Z",
		},
		{
			number: null,
			action: "warn",
			userId: "100000000000000003",
			username: "ada",
			moderatorId: "100000000000000001",
			moderatorName: "sam",
			reason: "Spam",
			durationMs: null,
			dm: null,
			source: "bot",
			at: "2026-01-02T09:00:00.000Z",
		},
		{
			number: 1,
			action: "ban",
			userId: "100000000000000004",
			username: "rex",
			moderatorId: "100000000000000001",
			moderatorName: "sam",
			reason: "No reason was given in Discord.",
			durationMs: null,
			dm: null,
			source: "discord",
			at: "2025-12-30T09:00:00.000Z",
		},
	],
	total: 3,
	page: 1,
	perPage: 10,
};

const directoryRow = (userId: string, name: string, extra: Partial<DirectoryPage["rows"][number]> = {}) => ({
	userId,
	displayName: name,
	username: name.toLowerCase(),
	avatarUrl: null,
	isBot: false,
	joinedAt: "2026-10-01T00:00:00.000Z",
	timedOutUntil: null,
	roleIds: [] as string[],
	warnings: 0,
	block: null,
	...extra,
});

export const memberDirectory: DirectoryPage = {
	rows: [
		directoryRow("100000000000000001", "Kermit", { block: "you" }),
		directoryRow("100000000000000002", "Kate", { roleIds: ["300000000000000001"], warnings: 2 }),
		directoryRow("100000000000000003", "Sam", { timedOutUntil: "2026-12-01T00:00:00.000Z" }),
		directoryRow("100000000000000004", "Ada", { block: "outranked" }),
	],
	next: null,
	scanStopped: false,
	searchCut: false,
	memberCount: 4,
	roles: [
		{ id: "300000000000000002", name: "Admins", colour: null },
		{ id: "300000000000000001", name: "Regulars", colour: "#336699" },
	],
	grantable: ["300000000000000001"],
	can: { roles: true, timeout: true, warn: true, kick: true, ban: true },
};

export const appealSettings: AppealSettings = {
	enabled: true,
	channelId: "400000000000000001",
	canSend: true,
	cooldownDays: 30,
	dashboard: true,
	open: 1,
};

export const appealPage: Paged<AppealRow> = {
	page: 1,
	perPage: 10,
	total: 1,
	items: [
		{
			id: "a".repeat(24),
			userId: "100000000000000002",
			username: "kate",
			text: "I was spamming, and I will not do it again.",
			status: "open",
			reason: "",
			decidedByName: null,
			decidedAt: null,
			createdAt: "2026-11-01T00:00:00.000Z",
			messageUrl: "https://discord.com/channels/900000000000000001/400000000000000001/500000000000000001",
		},
	],
};

export const ownAppeals: OwnAppeals = {
	servers: [
		{ guildId: "900000000000000001", name: "Testify HQ", iconUrl: null, open: null, againAt: null },
		{
			guildId: "900000000000000002",
			name: "Side Project",
			iconUrl: null,
			open: null,
			againAt: "2026-12-01T00:00:00.000Z",
		},
	],
	appeals: [
		{
			id: "b".repeat(24),
			guildId: "900000000000000002",
			guildName: "Side Project",
			status: "refused",
			text: "Please let me back, it was a mistake.",
			reason: "Not this time.",
			createdAt: "2026-10-20T00:00:00.000Z",
			decidedAt: "2026-11-01T00:00:00.000Z",
		},
	],
};

export const modmailSettings: ModmailSettings = {
	enabled: true,
	channelId: "400000000000000001",
	canUse: true,
	pingRoleId: null,
	anonymous: false,
	open: 1,
};

export const modmailConversations: ModmailConversations = {
	visible: true,
	items: [
		{
			id: "c".repeat(24),
			userId: "100000000000000002",
			username: "kate",
			threadUrl: "https://discord.com/channels/900000000000000001/600000000000000001",
			openedAt: "2026-11-05T00:00:00.000Z",
			lastMessageAt: "2026-11-05T01:00:00.000Z",
			waiting: true,
		},
	],
};

export const inviteOverview: InviteOverview = {
	settings: { enabled: true, logChannelId: null, canRead: true, canSend: false },
	top: [{ userId: "100000000000000001", name: "kermit", joins: 5, left: 2 }],
	recent: [
		{
			memberId: "100000000000000002",
			memberName: "kate",
			inviterId: "100000000000000001",
			inviterName: "kermit",
			code: "abc123",
			vanity: false,
			joinedAt: "2026-11-05T00:00:00.000Z",
			leftAt: null,
		},
	],
};

export const wordFilterSettings: WordFilterSettings = { ...WORD_FILTER_DEFAULTS, botMissing: [], alertCanSend: true };
