import { AuditLogEvent, PermissionFlagsBits } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { classify, grantedDanger, type Observed, Watch } from "@lib/antiNuke/watchdog.util";
import { DEFAULT_ANTI_NUKE } from "@testify/shared";

const GUILD = "900000000000000001";
const ROGUE = "100000000000000005";
const ROLE = "300000000000000007";

const entry = (action: AuditLogEvent, changes: { key: string; old?: unknown; new?: unknown }[] = []) =>
	({ action, executorId: ROGUE, targetId: ROLE, changes }) as unknown as Parameters<typeof classify>[0];

const ban: Observed = { executorId: ROGUE, kind: "removals", detail: "banned a member" };

describe("classify", () => {
	it("names every watched action and ignores the rest", () => {
		expect(classify(entry(AuditLogEvent.MemberBanAdd))?.kind).toBe("removals");
		expect(classify(entry(AuditLogEvent.MemberKick))?.kind).toBe("removals");
		expect(classify(entry(AuditLogEvent.ChannelDelete))?.kind).toBe("deletes");
		expect(classify(entry(AuditLogEvent.RoleDelete))?.kind).toBe("deletes");
		expect(classify(entry(AuditLogEvent.WebhookCreate))?.kind).toBe("webhooks");
		expect(classify(entry(AuditLogEvent.BotAdd))?.kind).toBe("instant");
		expect(classify(entry(AuditLogEvent.MemberPrune))?.kind).toBe("instant");
		expect(classify(entry(AuditLogEvent.MessageDelete))).toBeNull();
		expect(classify({ ...entry(AuditLogEvent.MemberBanAdd), executorId: null })).toBeNull();
	});

	/** Turning Administrator on for a role is how one stolen account hands the server to another. */
	it("treats a dangerous permission given to a role as instant, and a harmless one as nothing", () => {
		const admin = entry(AuditLogEvent.RoleUpdate, [
			{
				key: "permissions",
				old: "0",
				new: String(PermissionFlagsBits.Administrator | PermissionFlagsBits.SendMessages),
			},
		]);
		expect(classify(admin)).toEqual({
			executorId: ROGUE,
			kind: "instant",
			detail: "gave a role Administrator",
			grant: { roleId: ROLE, permissions: ["Administrator"] },
		});

		const harmless = entry(AuditLogEvent.RoleUpdate, [
			{ key: "permissions", old: "0", new: String(PermissionFlagsBits.SendMessages) },
		]);
		expect(classify(harmless)).toBeNull();
		expect(classify(entry(AuditLogEvent.RoleUpdate, [{ key: "name", old: "a", new: "b" }]))).toBeNull();
	});

	it("only counts what the change added", () => {
		const already = String(PermissionFlagsBits.BanMembers);
		const both = String(PermissionFlagsBits.BanMembers | PermissionFlagsBits.ManageGuild);
		expect(grantedDanger(entry(AuditLogEvent.RoleUpdate, [{ key: "permissions", old: already, new: both }]))).toEqual([
			"ManageGuild",
		]);
		expect(grantedDanger(entry(AuditLogEvent.RoleCreate, [{ key: "permissions", new: "not a number" }]))).toEqual([]);
	});
});

describe("Watch", () => {
	/** A simulated nuke: on Balanced the fifth ban in ten minutes is the one that contains. */
	it("trips on the threshold and not one before it", () => {
		const watch = new Watch();
		const verdicts = [0, 1, 2, 3, 4].map((second) => watch.judge(GUILD, ban, DEFAULT_ANTI_NUKE, second * 1_000));
		expect(verdicts.map((verdict) => verdict.kind)).toEqual(["counted", "counted", "counted", "counted", "trip"]);
		expect(verdicts[4]).toEqual({ kind: "trip", count: 5, contain: true });
	});

	it("follows the tier, and forgets what is older than the window", () => {
		const watch = new Watch();
		const strict = { ...DEFAULT_ANTI_NUKE, tier: "strict" as const };
		watch.judge(GUILD, ban, strict, 0);
		watch.judge(GUILD, ban, strict, 11 * MINUTE_MS);
		watch.judge(GUILD, ban, strict, 12 * MINUTE_MS);
		expect(watch.judge(GUILD, ban, strict, 13 * MINUTE_MS).kind).toBe("trip");

		const relaxed = { ...DEFAULT_ANTI_NUKE, tier: "relaxed" as const };
		const instant: Observed = { executorId: ROGUE, kind: "instant", detail: "added a bot" };
		expect(new Watch().judge(GUILD, instant, relaxed, 0)).toEqual({ kind: "trip", count: 1, contain: false });
	});

	it("answers once per person per window, except a fresh dangerous grant", () => {
		const watch = new Watch();
		for (let second = 0; second < 5; second++) watch.judge(GUILD, ban, DEFAULT_ANTI_NUKE, second);
		expect(watch.judge(GUILD, ban, DEFAULT_ANTI_NUKE, 6).kind).toBe("counted");

		const grant: Observed = { ...ban, kind: "instant", grant: { roleId: ROLE, permissions: ["Administrator"] } };
		expect(watch.judge(GUILD, grant, DEFAULT_ANTI_NUKE, 7).kind).toBe("trip");
	});

	it("keeps servers and people apart", () => {
		const watch = new Watch();
		for (let second = 0; second < 4; second++) watch.judge(GUILD, ban, DEFAULT_ANTI_NUKE, second);
		expect(watch.judge("900000000000000002", ban, DEFAULT_ANTI_NUKE, 5).kind).toBe("counted");
		expect(watch.judge(GUILD, { ...ban, executorId: "100000000000000006" }, DEFAULT_ANTI_NUKE, 5).kind).toBe("counted");
	});
});
