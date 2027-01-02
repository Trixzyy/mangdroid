import { Collection, PermissionsBitField } from "discord.js";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { type AuditAct, actFor } from "@lib/moderation/auditActs.util";
import { entryFiles, writeAuditLog } from "@lib/moderation/auditLog.util";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { type HeldMessage } from "@lib/moderation/mediaCache.util";
import { type AuditRoute } from "@testify/shared";
import { buttonsOf } from "@tests/helpers/containers";
import { createMockChannel, createMockClient, createMockGuild } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({ getAuditLogConfig: jest.fn() }));
jest.mock("@lib/moderation/auditActs.util", () => ({ actFor: jest.fn() }));

const MAIN = "400000000000000001";
const MEMBERS = "400000000000000002";
const DELETED = "400000000000000009";

const stored = jest.mocked(getAuditLogConfig);
const sent = jest.fn((_channelId: string, _message: never) => Promise.resolve({}));

function guildWhere(closed: string[] = []) {
	const channels = [MAIN, MEMBERS].map((id) => {
		const allowed = closed.includes(id) ? 0n : PermissionsBitField.All;
		return createMockChannel({
			id,
			send: (message: never) => sent(id, message),
			permissionsFor: () => new PermissionsBitField(allowed),
		} as never);
	});
	return createMockGuild({ channels: { cache: new Collection(channels.map((one) => [one.id, one])) } as never });
}

function configured(routes: AuditRoute[] = [], enabledLogs = ["all"]): void {
	stored.mockResolvedValue({ guildId: "1", channelId: MAIN, enabledLogs, routes } as never);
}

const entry = (event: AuditEntry["event"], more: Partial<AuditEntry> = {}): AuditEntry => ({
	event,
	icon: "clipboard",
	title: "Something",
	tone: "plain",
	lines: [],
	...more,
});

const channelsSentTo = (): string[] => sent.mock.calls.map(([channelId]) => channelId);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(actFor).mockResolvedValue(null);
});

describe("writeAuditLog", () => {
	it("posts in the channel its group was given, and in the main one otherwise", async () => {
		configured([{ scope: "Members", channelId: MEMBERS }]);

		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));
		await writeAuditLog(createMockClient(), guildWhere(), entry("roleCreate"));

		expect(channelsSentTo()).toEqual([MEMBERS, MAIN]);
	});

	it("posts nowhere when that channel was deleted or refuses the bot", async () => {
		configured([{ scope: "Members", channelId: DELETED }]);
		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));

		configured([{ scope: "Members", channelId: MEMBERS }]);
		await writeAuditLog(createMockClient(), guildWhere([MEMBERS]), entry("memberJoin"));

		expect(sent).not.toHaveBeenCalled();
	});

	it("leaves out an event that is off", async () => {
		configured([], ["banAdd"]);

		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));

		expect(sent).not.toHaveBeenCalled();
	});

	it("posts nothing when nobody can say what changed", async () => {
		configured();
		const unsure = entry("memberUpdate", { needsAct: true, source: { actions: [] } });
		await writeAuditLog(createMockClient(), guildWhere(), unsure);
		expect(sent).not.toHaveBeenCalled();

		jest.mocked(actFor).mockResolvedValue({ by: null, reason: null, rule: null } as AuditAct);
		await writeAuditLog(createMockClient(), guildWhere(), unsure);
		expect(sent).toHaveBeenCalledTimes(1);
	});

	it("names a moderator the bot had not met", async () => {
		configured();
		const client = createMockClient({ users: { fetch: () => Promise.resolve({ username: "mandy" }) } } as never);
		jest.mocked(actFor).mockResolvedValue({ by: { id: "2", name: null }, reason: null, rule: null } as AuditAct);

		await writeAuditLog(client, guildWhere(), entry("banAdd", { source: { actions: [] } }));

		expect(JSON.stringify(sent.mock.calls[0]?.[1])).toContain("[@mandy](https://discord.com/users/2)");
	});

	it("links to the dashboard only where Discord would take the link", async () => {
		configured();
		const linked = async (DASHBOARD_BASE_URL: string): Promise<unknown[]> => {
			const env = { DASHBOARD_ENABLED: true, DASHBOARD_BASE_URL };
			const client = createMockClient({ env } as never);
			await writeAuditLog(client, guildWhere(), entry("memberJoin", { screen: "/members/1" }));
			return buttonsOf(sent.mock.calls.at(-1)![1]).map(({ url }) => url);
		};

		expect(await linked("http://localhost:3000")).toEqual([]);
		expect(await linked("https://testify.example.com")).toEqual([
			"https://testify.example.com/guilds/400000000000000004/members/1",
		]);
	});

	it("leaves out an entry from an ignored channel, and still logs the rest", async () => {
		const ignoredChannelIds = ["400000000000000005"];
		stored.mockResolvedValue({ channelId: MAIN, enabledLogs: ["all"], routes: [], ignoredChannelIds } as never);

		await writeAuditLog(createMockClient(), guildWhere(), entry("messageDelete", { channelIds: ignoredChannelIds }));
		expect(sent).not.toHaveBeenCalled();

		await writeAuditLog(createMockClient(), guildWhere(), entry("messageDelete", { channelIds: [MEMBERS] }));
		await writeAuditLog(createMockClient(), guildWhere(), entry("banAdd"));
		expect(sent).toHaveBeenCalledTimes(2);
	});

	/** Audit logging is a side effect; it must never take the originating action down. */
	it("warns rather than throwing when a post fails, unless the bot has left that server", async () => {
		configured();
		const guild = guildWhere();
		const warningsIn = async (servers: string[]): Promise<number> => {
			sent.mockRejectedValueOnce(new Error("Missing Access"));
			const client = createMockClient({
				guilds: { cache: new Collection(servers.map((id) => [id, guild])) },
				logger: { warn: jest.fn() },
			} as never);
			await expect(writeAuditLog(client, guild, entry("roleDelete"))).resolves.toBeUndefined();
			return jest.mocked(client.logger.warn).mock.calls.length;
		};

		expect(await warningsIn([guild.id])).toBe(1);
		expect(await warningsIn([])).toBe(0);
	});
});

describe("re-posted copies", () => {
	const copy = (adultOnly: boolean, count = 1): HeldMessage => ({
		guildId: "1",
		authorId: "2",
		adultOnly,
		files: Array.from({ length: count }, (_, index) => ({
			attachmentId: String(index),
			name: `${String(index)}.png`,
			data: Buffer.from("x"),
			spoiler: index === 0,
		})),
		expiresAt: 0,
	});

	/** A spoiler stays one when re-posted, which Discord reads from the file's name. */
	it("re-posts copies with the entry, a spoiler still marked as one, ten at most", () => {
		const { files, heldBack } = entryFiles(
			{ files: [{ name: "own.txt", data: Buffer.from("t") }], media: copy(false, 12) },
			false,
		);

		expect(heldBack).toBeNull();
		expect(files).toHaveLength(10);
		expect(files.map((file) => file.name).slice(0, 3)).toEqual(["own.txt", "SPOILER_0.png", "1.png"]);
	});

	/** Media from an age-restricted channel never lands in a log channel that is not one. */
	it("holds back copies from an age-restricted channel unless the log is age-restricted too", () => {
		expect(entryFiles({ media: copy(true) }, false)).toMatchObject({
			files: [],
			heldBack: expect.stringContaining("age-restricted") as string,
		});
		expect(entryFiles({ media: copy(true) }, true).files).toHaveLength(1);
		expect(entryFiles({ media: null }, false)).toEqual({ files: [], heldBack: null });
	});

	/** A post made of components shows no player for a voice message, so the files answer it. */
	it("answers the entry with the copies, and says in it when they were held back", async () => {
		configured();
		const reply = jest.fn((_message: unknown) => Promise.resolve({}));
		sent.mockResolvedValue({ reply });

		await writeAuditLog(createMockClient(), guildWhere(), entry("messageDelete", { media: copy(false) }));
		await writeAuditLog(createMockClient(), guildWhere(), entry("messageDelete", { media: copy(true) }));

		expect(reply).toHaveBeenCalledTimes(1);
		expect(reply.mock.calls[0]?.[0]).toMatchObject({ files: [{ name: "SPOILER_0.png" }] });
		expect(JSON.stringify(sent.mock.calls[1])).toContain("Copies held back");
	});
});
