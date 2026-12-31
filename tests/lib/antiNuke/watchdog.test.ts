import { AuditLogEvent, PermissionFlagsBits } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { classify, grantedDanger, type Observed, Recent, Watch } from "@lib/antiNuke/watchdog.util";
import { DEFAULT_ANTI_NUKE } from "@testify/shared";

const GUILD = "900000000000000001";
const ROGUE = "100000000000000005";
const ROLE = "300000000000000007";

const entry = (action: AuditLogEvent, changes: { key: string; old?: unknown; new?: unknown }[] = []) =>
	({ action, executorId: ROGUE, targetId: ROLE, changes }) as unknown as Parameters<typeof classify>[0];

const ban: Observed = {
	executorId: ROGUE,
	kind: "removals",
	detail: "banned a member",
	item: { type: "ban", targetId: "100000000000000077", name: "victim", data: null },
};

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
			item: { type: "grant", targetId: ROLE, name: null, data: { permissions: ["Administrator"] } },
		});

		expect(classify({ ...admin, target: { name: "Mods" } })?.item.name).toBe("Mods");

		const harmless = entry(AuditLogEvent.RoleUpdate, [
			{ key: "permissions", old: "0", new: String(PermissionFlagsBits.SendMessages) },
		]);
		expect(classify(harmless)).toBeNull();
		expect(classify(entry(AuditLogEvent.RoleUpdate, [{ key: "name", old: "a", new: "b" }]))).toBeNull();
	});

	/** Undo makes a deleted channel again from what Discord put in the delete entry, so that is what is kept. */
	it("keeps what a deleted channel or role was, and only the name of anything else", () => {
		const deleted = classify(
			entry(AuditLogEvent.ChannelDelete, [
				{ key: "name", old: "general" },
				{ key: "type", old: 0 },
			]),
		);
		expect(deleted?.item).toEqual({
			type: "channel",
			targetId: ROLE,
			name: "general",
			data: { name: "general", type: 0 },
		});

		const banned = classify({
			...entry(AuditLogEvent.MemberBanAdd),
			target: { username: "victim" },
		});
		expect(banned?.item).toEqual({ type: "ban", targetId: ROLE, name: "victim", data: null });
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
		expect(verdicts[4]).toEqual({ kind: "trip", count: 5, contain: true, raised: false, byAlarm: false });
	});

	it("follows the tier, and forgets what is older than the window", () => {
		const watch = new Watch();
		const strict = { ...DEFAULT_ANTI_NUKE, tier: "strict" as const };
		watch.judge(GUILD, ban, strict, 0);
		watch.judge(GUILD, ban, strict, 11 * MINUTE_MS);
		watch.judge(GUILD, ban, strict, 12 * MINUTE_MS);
		expect(watch.judge(GUILD, ban, strict, 13 * MINUTE_MS).kind).toBe("trip");

		const relaxed = { ...DEFAULT_ANTI_NUKE, tier: "relaxed" as const };
		const instant: Observed = { ...ban, kind: "instant", detail: "added a bot" };
		expect(new Watch().judge(GUILD, instant, relaxed, 0)).toEqual({
			kind: "trip",
			count: 1,
			contain: false,
			raised: false,
			byAlarm: false,
		});
	});

	/** One channel deleted on a quiet server was reported as containing somebody on the spot. */
	it("never trips on one deletion on any tier, and trips on each tier's own line", () => {
		const lines = { relaxed: 5, balanced: 3, strict: 2 } as const;
		for (const [tier, line] of Object.entries(lines)) {
			const watch = new Watch();
			const settings = { ...DEFAULT_ANTI_NUKE, tier: tier as keyof typeof lines };
			const deleted: Observed = { ...ban, kind: "deletes", detail: "deleted a channel" };
			const kinds = Array.from({ length: line }, (_, n) => watch.judge(GUILD, deleted, settings, n).kind);
			expect([tier, kinds]).toEqual([tier, [...Array<string>(line - 1).fill("counted"), "trip"]]);
		}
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

describe("Recent", () => {
	it("holds a person's actions over the window and hands them over once", () => {
		const recent = new Recent();
		const held = (minute: number) => ({ ...ban.item, at: new Date(minute * MINUTE_MS) });
		recent.add("a", held(0), 0);
		recent.add("a", held(11), 11 * MINUTE_MS);
		recent.add("a", held(12), 12 * MINUTE_MS);
		recent.add("b", held(12), 12 * MINUTE_MS);

		expect(recent.take("a").map((each) => each.at.getTime())).toEqual([11 * MINUTE_MS, 12 * MINUTE_MS]);
		expect(recent.take("a")).toEqual([]);
		expect(recent.take("b")).toHaveLength(1);
	});
});

describe("the server-wide alarm", () => {
	const deleteBy = (n: number): Observed => ({
		...ban,
		executorId: `10000000000000010${String(n)}`,
		kind: "deletes",
		detail: "deleted a channel",
	});

	/** Five accounts deleting one channel each stays under every person's limit, and is still an attack. */
	it("adds up everybody's actions, then contains anybody's first one for an hour", () => {
		const watch = new Watch();
		for (let n = 0; n < 4; n++)
			expect(watch.judge(GUILD, deleteBy(n), DEFAULT_ANTI_NUKE, n)).toEqual({
				kind: "counted",
				count: 1,
				raised: false,
			});

		expect(watch.judge(GUILD, deleteBy(4), DEFAULT_ANTI_NUKE, 4)).toEqual({
			kind: "trip",
			count: 1,
			contain: true,
			raised: true,
			byAlarm: true,
		});
		expect(watch.alarmUntil(GUILD, 4)).toBe(4 + 60 * MINUTE_MS);
		expect(
			watch.judge(GUILD, { ...ban, executorId: "100000000000000200" }, DEFAULT_ANTI_NUKE, 30 * MINUTE_MS),
		).toMatchObject({
			kind: "trip",
			raised: false,
		});
		expect(watch.alarmUntil(GUILD, 61 * MINUTE_MS)).toBeNull();
		expect(watch.alarmUntil("900000000000000002", 5)).toBeNull();
	});

	it("is off on Relaxed, tighter on Strict, and starts again once stood down", () => {
		const relaxed = new Watch();
		const loose = { ...DEFAULT_ANTI_NUKE, tier: "relaxed" as const };
		for (let n = 0; n < 9; n++) relaxed.judge(GUILD, deleteBy(n), loose, n);
		expect(relaxed.alarmUntil(GUILD, 10)).toBeNull();

		const strict = new Watch();
		const tight = { ...DEFAULT_ANTI_NUKE, tier: "strict" as const };
		strict.judge(GUILD, deleteBy(0), tight, 0);
		strict.judge(GUILD, deleteBy(1), tight, 1);
		expect(strict.judge(GUILD, deleteBy(2), tight, 2).raised).toBe(true);

		expect(strict.endAlarm(GUILD)).toBe(true);
		expect(strict.endAlarm(GUILD)).toBe(false);
		expect(strict.judge(GUILD, deleteBy(3), tight, 3)).toMatchObject({ kind: "counted", raised: false });
	});

	/** The owner tidying up their own channels raised the alarm, and the next person's single deletion was contained. */
	it("never counts the owner or the trusted list towards it", () => {
		const watch = new Watch();
		for (let n = 0; n < 6; n++) watch.judge(GUILD, deleteBy(0), DEFAULT_ANTI_NUKE, n, false);
		expect(watch.alarmUntil(GUILD, 6)).toBeNull();
		expect(watch.judge(GUILD, deleteBy(1), DEFAULT_ANTI_NUKE, 7)).toMatchObject({ kind: "counted", count: 1 });
	});

	/** One person already has a limit of their own; the alarm is for an attack spread over several accounts. */
	it("needs more than one person, and says when the alarm alone made an action trip", () => {
		const watch = new Watch();
		const strict = { ...DEFAULT_ANTI_NUKE, tier: "strict" as const };
		const bot: Observed = { ...ban, kind: "instant", detail: "added a bot" };
		watch.judge(GUILD, bot, strict, 0);
		watch.judge(GUILD, bot, strict, 1);
		expect(watch.alarmUntil(GUILD, 2)).toBeNull();

		expect(watch.judge(GUILD, { ...bot, executorId: "100000000000000300" }, strict, 2).raised).toBe(true);
		expect(watch.judge(GUILD, deleteBy(5), strict, 3)).toMatchObject({ kind: "trip", count: 1, byAlarm: true });
	});
});
