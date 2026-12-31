import { AuditLogEvent, type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { getCaseSettings } from "@database/repositories/caseRepository";
import { recordCase } from "@lib/moderation/caseActions.util";
import {
	creditAsker,
	NO_DISCORD_REASON,
	outsideActionOf,
	recordOutsideAction,
} from "@lib/moderation/outsideCases.util";

jest.mock("@database/repositories/caseRepository", () => ({ getCaseSettings: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@lib/moderation/caseActions.util", () => ({ recordCase: jest.fn(() => Promise.resolve(null)) }));

const BOT = "100000000000000099";
const MOD = "100000000000000009";
const SAM = "100000000000000001";
const OTHER_BOT = "100000000000000050";
const THIRD_BOT = "100000000000000051";
const AT = Date.parse("2026-12-06T12:00:00.000Z");

type Entry = Parameters<typeof outsideActionOf>[0];

function entry(overrides: Partial<Entry> = {}): Entry {
	return {
		action: AuditLogEvent.MemberBanAdd,
		executorId: MOD,
		targetId: SAM,
		reason: "raiding",
		changes: [],
		createdTimestamp: AT,
		...overrides,
	};
}

const timeoutChange = (old: string | undefined, now: string | undefined): Entry["changes"] =>
	[{ key: "communication_disabled_until", old, new: now }] as unknown as Entry["changes"];

describe("outsideActionOf", () => {
	it("reads each kind of moderation entry, and nothing else, as a case", () => {
		const rows: [string, Entry, unknown][] = [
			["ban", entry(), { action: "ban", userId: SAM, moderatorId: MOD, reason: "raiding", durationMs: null }],
			["unban", entry({ action: AuditLogEvent.MemberBanRemove }), expect.objectContaining({ action: "unban" })],
			["kick", entry({ action: AuditLogEvent.MemberKick }), expect.objectContaining({ action: "kick" })],
			[
				"timeout for an hour",
				entry({
					action: AuditLogEvent.MemberUpdate,
					changes: timeoutChange(undefined, "2026-12-06T13:00:00.400Z"),
				}),
				expect.objectContaining({ action: "timeout", durationMs: 3_600_000 }),
			],
			[
				"timeout lifted early",
				entry({ action: AuditLogEvent.MemberUpdate, changes: timeoutChange("2026-12-06T13:00:00.000Z", undefined) }),
				expect.objectContaining({ action: "untimeout", durationMs: null }),
			],
			["a nickname change", entry({ action: AuditLogEvent.MemberUpdate, changes: [] }), null],
			[
				"clearing a timeout that had already run out",
				entry({ action: AuditLogEvent.MemberUpdate, changes: timeoutChange("2026-12-06T11:00:00.000Z", undefined) }),
				null,
			],
			["a channel being made", entry({ action: AuditLogEvent.ChannelCreate }), null],
			["an entry with nobody behind it", entry({ executorId: null }), null],
		];

		const wrong = rows.filter(([, given, expected]) => {
			try {
				expect(outsideActionOf(given, BOT)).toEqual(expected);
				return false;
			} catch {
				return true;
			}
		});
		expect(wrong.map(([name]) => name)).toEqual([]);
	});

	/** The bot records its own bans, raid holds and warning steps itself; reading them back here would number them twice. */
	it("leaves out what the bot itself did", () => {
		expect(outsideActionOf(entry({ executorId: BOT }), BOT)).toBeNull();
	});

	it("says no reason was given rather than storing an empty one", () => {
		expect(outsideActionOf(entry({ reason: null }), BOT)?.reason).toBe(NO_DISCORD_REASON);
		expect(outsideActionOf(entry({ reason: "   " }), BOT)?.reason).toBe(NO_DISCORD_REASON);
	});
});

describe("creditAsker", () => {
	const ban = (reason: string, durationMs: number | null = null) =>
		({ action: "ban", userId: SAM, moderatorId: OTHER_BOT, reason, durationMs }) as const;

	it("credits whoever the reason ends by naming, and takes the note off the reason", () => {
		expect(creditAsker(ban(`raiding (by ${MOD})`))).toEqual({ ...ban("raiding"), moderatorId: MOD });
		expect(creditAsker(ban(`(by ${MOD})`))).toEqual({ ...ban(NO_DISCORD_REASON), moderatorId: MOD });
	});

	it("reads how long a ban is for, and leaves the length Discord gave a timeout", () => {
		expect(creditAsker(ban(`raiding (by ${MOD} for 1d12h)`)).durationMs).toBe(129_600_000);
		expect(creditAsker({ ...ban(`spam (by ${MOD} for 7d)`, 60_000), action: "timeout" }).durationMs).toBe(60_000);
		expect(creditAsker({ ...ban(`sorry (by ${MOD} for 7d)`), action: "unban" }).durationMs).toBeNull();
	});

	it("leaves a reason alone when it does not end that way", () => {
		const reasons = ["raiding", `(by ${MOD}) raiding`, "raiding (by mod)", "raiding (by 123)", `raiding (by ${MOD}`];
		expect(reasons.filter((reason) => creditAsker(ban(reason)).reason !== reason)).toEqual([]);
		expect(reasons.filter((reason) => creditAsker(ban(reason)).moderatorId !== OTHER_BOT)).toEqual([]);
	});
});

describe("recordOutsideAction", () => {
	const guild = { id: "900000000000000001" } as Guild;
	const client = {
		user: { id: BOT },
		users: {
			fetch: jest.fn((id: string) => {
				if (id === MOD) return Promise.resolve({ username: "mod", bot: false });
				if (id === OTHER_BOT) return Promise.resolve({ username: "helper", bot: true });
				if (id === THIRD_BOT) return Promise.resolve({ username: "third", bot: true });
				return Promise.reject(new Error("unknown"));
			}),
		},
	} as unknown as TestifyClient;

	beforeEach(() => {
		jest.clearAllMocks();
	});

	it("records a ban made in Discord as a case from Discord, naming who did it", async () => {
		await recordOutsideAction(client, guild, entry());

		expect(recordCase).toHaveBeenCalledWith(guild, {
			action: "ban",
			user: { id: SAM, username: SAM },
			moderator: { id: MOD, name: "mod" },
			reason: "raiding",
			durationMs: null,
			source: "discord",
		});
	});

	it("credits the moderator another bot names, and the bot when it names nobody", async () => {
		await recordOutsideAction(client, guild, entry({ executorId: OTHER_BOT, reason: `raiding (by ${MOD})` }));
		await recordOutsideAction(client, guild, entry({ executorId: OTHER_BOT }));

		const recorded = jest.mocked(recordCase).mock.calls.map(([, input]) => [input.moderator, input.reason]);
		expect(recorded).toEqual([
			[{ id: MOD, name: "mod" }, "raiding (through helper)"],
			[{ id: OTHER_BOT, name: "helper" }, "raiding"],
		]);
	});

	it("keeps the case with the bot when it names itself, another bot or an account nobody can find", async () => {
		const reasons = [OTHER_BOT, THIRD_BOT, SAM].map((id) => `raiding (by ${id} for 7d)`);
		for (const reason of reasons) {
			await recordOutsideAction(client, guild, entry({ executorId: OTHER_BOT, reason }));
		}

		const recorded = jest.mocked(recordCase).mock.calls.map(([, input]) => [input.moderator, input.reason]);
		expect(recorded).toEqual(reasons.map((reason) => [{ id: OTHER_BOT, name: "helper" }, reason]));
	});

	it("does not let a person put their own ban on someone else", async () => {
		const reason = `raiding (by ${SAM})`;
		await recordOutsideAction(client, guild, entry({ reason }));

		expect(recordCase).toHaveBeenCalledWith(
			guild,
			expect.objectContaining({ moderator: { id: MOD, name: "mod" }, reason }),
		);
	});

	it("records nothing in a server that turned it off, or for an entry that is not a case", async () => {
		jest.mocked(getCaseSettings).mockResolvedValueOnce({ logChannelId: null, outside: false });
		await recordOutsideAction(client, guild, entry());
		await recordOutsideAction(client, guild, entry({ action: AuditLogEvent.RoleCreate }));

		expect(recordCase).not.toHaveBeenCalled();
	});

	it("does not read the settings for an entry that is not moderation", async () => {
		await recordOutsideAction(client, guild, entry({ action: AuditLogEvent.MessageDelete }));

		expect(getCaseSettings).not.toHaveBeenCalled();
	});
});
