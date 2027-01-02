import { GuildFeature } from "discord.js";
import { DAY_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { Economy } from "@database/models/economy.schema";
import { Giveaway } from "@database/models/giveaway.schema";
import { MemberDays } from "@database/models/insights.schema";
import { InviteJoin, InviteSettingsConfig } from "@database/models/invite.schema";
import { LevelConfig, UserLevel } from "@database/models/levelling.schema";
import { ModCaseEntry } from "@database/models/modCase.schema";
import { Warnings } from "@database/models/moderation.schema";
import { findGiveaway, type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { dayKey } from "@database/repositories/insightsRepository";
import { clearInviteCache } from "@database/repositories/inviteRepository";
import { clearLevelSettingsCache } from "@database/repositories/levelRepository";
import { changeGiveaway, endGiveaway, startGiveaway, startGiveawayNow } from "@lib/giveaways/giveawayActions.util";
import { clearRecentGiveaways, enterGiveaway, leaveGiveaway } from "@lib/giveaways/giveawayEntries.util";
import { type EntrantFacts, judge, requirementProgress } from "@lib/giveaways/giveawayRequirements.util";
import { activity } from "@lib/info/activity.util";
import { type GiveawayRequirement } from "@testify/shared";
import {
	CHANNEL,
	type FakeDiscord,
	fakeDiscord,
	GUILD,
	HOST,
	memberOf,
	people,
	ROLES,
	saidIn,
} from "@tests/helpers/giveaways";
import { describeWithMongo } from "@tests/helpers/mongo";

const NOW = new Date("2027-01-01T12:00:00Z");
const ago = (days: number, from = NOW): Date => new Date(from.getTime() - days * DAY_MS);
const [VIP = "", MUTED = ""] = ROLES;
const [ANN = "", BEN = ""] = people(2);

const facts = (known: Partial<EntrantFacts> = {}): EntrantFacts => ({
	now: NOW,
	roleIds: [],
	boosting: false,
	wearsTag: false,
	accountMade: ago(100),
	joined: ago(10),
	level: 0,
	days: new Map(),
	invited: 0,
	streak: 0,
	quests: 0,
	prestige: 0,
	catches: 0,
	lastWin: null,
	lastPunished: null,
	...known,
});

describe("one requirement", () => {
	it.each<[GiveawayRequirement, Partial<EntrantFacts>, Partial<EntrantFacts>]>([
		[{ kind: "level", count: 5 }, { level: 5 }, { level: 4 }],
		[{ kind: "roles", roleIds: [VIP, MUTED], all: false }, { roleIds: [MUTED] }, { roleIds: [] }],
		[{ kind: "roles", roleIds: [VIP, MUTED], all: true }, { roleIds: [VIP, MUTED] }, { roleIds: [VIP] }],
		[{ kind: "notRoles", roleIds: [MUTED] }, {}, { roleIds: [MUTED] }],
		[{ kind: "booster" }, { boosting: true }, {}],
		[{ kind: "serverTag" }, { wearsTag: true }, {}],
		[{ kind: "memberFor", count: 10 }, { joined: ago(10) }, { joined: ago(9) }],
		[{ kind: "memberFor", count: 1 }, {}, { joined: null }],
		[{ kind: "accountAge", count: 30 }, {}, { accountMade: ago(29) }],
		[{ kind: "invites", count: 2 }, { invited: 2 }, { invited: 1 }],
		[{ kind: "streak", count: 3 }, { streak: 3 }, { streak: 2 }],
		[{ kind: "quests", count: 3 }, { quests: 3 }, {}],
		[{ kind: "prestige", count: 1 }, { prestige: 1 }, {}],
		[{ kind: "catches", count: 4 }, { catches: 4 }, { catches: 3 }],
		[{ kind: "noWin", count: 30 }, {}, { lastWin: ago(29) }],
		[{ kind: "cleanRecord", count: 30 }, { lastPunished: ago(30) }, { lastPunished: ago(1) }],
	])("%j is met by what it asks for and by nothing less", (requirement, enough, short) => {
		expect(requirementProgress(requirement, facts(enough)).met).toBe(true);
		expect(requirementProgress(requirement, facts(short)).met).toBe(false);
	});

	it("counts messages and days only inside its own window", () => {
		const days = new Map([
			["2027-01-01", 3],
			["2026-12-30", 4],
			["2026-12-20", 90],
		]);
		const shown = (requirement: GiveawayRequirement) => requirementProgress(requirement, facts({ days })).have;
		expect(shown({ kind: "messages", count: 50, days: 3 })).toBe(7);
		expect(shown({ kind: "messages", count: 50, days: 30 })).toBe(97);
		expect(shown({ kind: "activeDays", count: 3, days: 3 })).toBe(2);
	});

	it("says from when waiting is enough", () => {
		expect(requirementProgress({ kind: "memberFor", count: 30 }, facts()).from).toEqual(ago(-20));
	});
});

describe("the verdict", () => {
	const met = (requirement: GiveawayRequirement, yes: boolean) => ({ requirement, met: yes });
	const question = met({ kind: "question", question: "?", answers: ["a"] }, false);

	it("asks the question only once nothing else is missing", () => {
		expect(judge([met({ kind: "booster" }, true), question], false)).toBe("ask");
		expect(judge([met({ kind: "booster" }, false), question], false)).toBe("short");
	});

	it("takes any one when one is enough, but never past a requirement that keeps people out", () => {
		const level = met({ kind: "level", count: 5 }, true);
		const booster = met({ kind: "booster" }, false);
		expect(judge([level, booster], false)).toBe("short");
		expect(judge([level, booster], true)).toBe("in");
		expect(judge([level, booster, met({ kind: "notRoles", roleIds: [MUTED] }, false)], true)).toBe("short");
		expect(judge([booster, question], true)).toBe("ask");
	});
});

describeWithMongo("a giveaway with requirements", () => {
	let discord: FakeDiscord;

	beforeEach(() => {
		discord = fakeDiscord();
		clearRecentGiveaways();
		clearLevelSettingsCache();
		clearInviteCache();
		activity.drain();
	});

	afterEach(() => {
		discord.client.timers.stopAll();
	});

	const start = (
		requirements: GiveawayRequirement[],
		more: Partial<Parameters<typeof startGiveaway>[2]> = {},
	): Promise<StoredGiveaway> =>
		startGiveaway(
			discord.client,
			discord.guild,
			{
				channelId: CHANNEL,
				prize: "Nitro",
				description: "",
				winnerCount: 1,
				durationMs: 3_600_000,
				startAt: null,
				hostedBy: HOST,
				gift: null,
				requirements,
				...more,
			},
			{ mayGive: true },
		);
	const enter = (id: string, userId: string, roles: string[] = [], answer?: string) => {
		discord.roles.set(userId, roles);
		return enterGiveaway(discord.client, GUILD, id, userId, {
			member: memberOf(discord.guild, userId, roles),
			...(answer === undefined ? {} : { answer }),
		});
	};
	const change = async (id: string, changes: Parameters<typeof changeGiveaway>[3]) => {
		await changeGiveaway(discord.client, discord.guild, id, changes, { mayGive: true });
		clearRecentGiveaways();
	};
	const draw = async (id: string): Promise<string[]> =>
		(await endGiveaway(discord.client, GUILD, id))?.winnerIds ?? ["not drawn"];

	it("lets in only who meets them, and shows them on the post", async () => {
		const giveaway = await start([{ kind: "roles", roleIds: [VIP], all: false }]);

		expect(saidIn(discord.send.mock.calls[0])).toContain(`<@&${VIP}>`);
		expect(await enter(giveaway.id, ANN)).toMatchObject({ kind: "short", progress: [{ met: false }] });
		expect((await enter(giveaway.id, BEN, [VIP])).kind).toBe("entered");
		expect(await draw(giveaway.id)).toEqual([BEN]);
	});

	it("passes over somebody who gave up what let them in, and keeps them if they have it back", async () => {
		const giveaway = await start([{ kind: "roles", roleIds: [VIP], all: false }]);
		await enter(giveaway.id, ANN, [VIP]);
		discord.roles.set(ANN, []);
		const other = await start([{ kind: "roles", roleIds: [VIP], all: false }]);
		await enter(other.id, BEN, [VIP]);

		expect(await draw(giveaway.id)).toEqual([]);
		expect(await draw(other.id)).toEqual([BEN]);
	});

	/** A level or a message count looks back over a window, so it can drop after somebody was told they are in. */
	it("does not take a place away for something that only had to be true on entering", async () => {
		const today = dayKey(new Date());
		await MemberDays.create({ guildId: GUILD, userId: ANN, day: today, messages: 9, expiresAt: ago(-60, new Date()) });
		const giveaway = await start([{ kind: "messages", count: 10, days: 7 }]);

		expect(await enter(giveaway.id, ANN)).toMatchObject({ kind: "short", progress: [{ have: 9 }] });
		activity.count({ guildId: GUILD, channelId: CHANNEL, userId: ANN });
		expect((await enter(giveaway.id, ANN)).kind).toBe("entered");
		await MemberDays.deleteMany({});
		activity.drain();
		expect((await enter(giveaway.id, ANN)).kind).toBe("already");
		expect(await draw(giveaway.id)).toEqual([ANN]);
	});

	it("never takes a place away for a requirement added after somebody entered", async () => {
		const giveaway = await start([]);
		await enter(giveaway.id, ANN);
		await change(giveaway.id, { requirements: [{ kind: "booster" }] });

		expect((await enter(giveaway.id, BEN)).kind).toBe("short");
		expect(await draw(giveaway.id)).toEqual([ANN]);
	});

	it("stops holding anybody to a requirement that was taken off, or a role that was deleted", async () => {
		const loosened = await start([{ kind: "roles", roleIds: [VIP], all: false }]);
		const deleted = await start([{ kind: "roles", roleIds: [MUTED], all: false }]);
		await enter(loosened.id, ANN, [VIP]);
		await enter(deleted.id, BEN, [MUTED]);
		await change(loosened.id, { requirements: [] });
		discord.roles.clear();
		discord.guild.roles.cache.delete(MUTED);

		expect(await draw(loosened.id)).toEqual([ANN]);
		expect(await draw(deleted.id)).toEqual([BEN]);
	});

	it("holds somebody let in by any one requirement to nothing when that one cannot be lost", async () => {
		await LevelConfig.create({ guildId: GUILD });
		await UserLevel.create({ guildId: GUILD, userId: ANN, level: 9 });
		const giveaway = await start(
			[
				{ kind: "level", count: 5 },
				{ kind: "roles", roleIds: [VIP], all: false },
			],
			{ anyRequirement: true },
		);
		await enter(giveaway.id, ANN, [VIP]);
		await enter(giveaway.id, BEN, [VIP]);
		discord.roles.clear();

		expect(await draw(giveaway.id)).toEqual([ANN]);
	});

	it("asks its question, takes the right answer and makes a wrong one wait", async () => {
		const giveaway = await start([{ kind: "question", question: "The code word?", answers: ["Mango"] }]);

		expect((await enter(giveaway.id, ANN)).kind).toBe("ask");
		expect((await enter(giveaway.id, ANN, [], "papaya")).kind).toBe("wrong");
		expect((await enter(giveaway.id, ANN, [], "mango")).kind).toBe("wait");
		expect((await enter(giveaway.id, ANN, [])).kind).toBe("wait");
		expect((await enter(giveaway.id, BEN, [], "mango!")).kind).toBe("entered");
		expect(saidIn(discord.send.mock.calls[0])).not.toMatch(/code word/);
	});

	it("checks again when somebody leaves and comes back", async () => {
		const giveaway = await start([{ kind: "roles", roleIds: [VIP], all: false }]);
		await enter(giveaway.id, ANN, [VIP]);
		await leaveGiveaway(discord.client, discord.guild, giveaway.id, ANN);

		expect((await enter(giveaway.id, ANN)).kind).toBe("short");
	});

	it("reads the economy, invites, past wins and the moderation record of this server alone", async () => {
		const now = new Date();
		await InviteSettingsConfig.create({ guildId: GUILD, enabled: true });
		const giveaway = await start([
			{ kind: "invites", count: 1 },
			{ kind: "streak", count: 3 },
			{ kind: "quests", count: 2 },
			{ kind: "prestige", count: 1 },
			{ kind: "catches", count: 1 },
			{ kind: "noWin", count: 30 },
			{ kind: "cleanRecord", count: 30 },
		]);
		const invited = { memberName: "x", joinedAt: now, expiresAt: ago(-9, now), inviterId: ANN };
		await InviteJoin.create([
			{ ...invited, guildId: GUILD, memberId: "1" },
			{ ...invited, guildId: GUILD, memberId: "2", leftAt: now },
		]);
		await Economy.create({
			guildId: GUILD,
			userId: ANN,
			lastDaily: ago(1, now),
			dailyStreak: 3,
			deeds: { quest: 2 },
			prestige: 1,
			catchLog: { salmon: { count: 1, best: 50 } },
		});
		const elsewhere = { guildId: "800000000000000001", userId: ANN, userTag: "ann" };
		const warning = { warnId: "1", executorId: "1", executorTag: "a", reason: "r", timestamp: now, edits: [] };
		await Warnings.create({ ...elsewhere, warnings: [warning] });
		expect((await enter(giveaway.id, ANN)).kind).toBe("entered");
		await leaveGiveaway(discord.client, discord.guild, giveaway.id, ANN);

		await Economy.updateOne({ userId: ANN }, { $set: { lastDaily: ago(3, now) } });
		await Warnings.create({ ...elsewhere, guildId: GUILD, warnings: [warning] });
		const won = await start([]);
		await enter(won.id, ANN);
		await draw(won.id);
		const outcome = await enter(giveaway.id, ANN);
		const missing = "progress" in outcome ? outcome.progress.filter((entry) => !entry.met) : [];
		expect(missing.map(({ requirement }) => requirement.kind)).toEqual(["streak", "noWin", "cleanRecord"]);
	});

	it("counts a timeout against a clean record, and not a warning staff took back", async () => {
		const giveaway = await start([{ kind: "cleanRecord", count: 7 }]);
		const entry = { username: "x", moderatorId: "1", moderatorName: "m", reason: "r", guildId: GUILD };
		await ModCaseEntry.create([
			{ ...entry, number: 1, action: "warn", userId: ANN },
			{ ...entry, number: 2, action: "timeout", userId: BEN },
		]);

		expect((await enter(giveaway.id, ANN)).kind).toBe("entered");
		expect((await enter(giveaway.id, BEN)).kind).toBe("short");
	});

	it("asks Discord before saying somebody does not wear the server's tag", async () => {
		discord.guild.features.push(GuildFeature.GuildTags);
		const giveaway = await start([{ kind: "serverTag" }]);
		const tagged = memberOf(discord.guild, ANN, [], {
			user: { id: ANN, createdAt: ago(9), primaryGuild: { identityGuildId: GUILD, identityEnabled: true } },
		});
		const fetch = jest.spyOn(discord.guild.members, "fetch").mockResolvedValue(tagged as never);

		expect((await enter(giveaway.id, ANN)).kind).toBe("entered");
		fetch.mockRestore();
		expect(await draw(giveaway.id)).toEqual([]);
	});

	it("refuses what nobody could meet here", async () => {
		await expect(start([{ kind: "level", count: 5 }])).rejects.toThrow(/Levelling is off/);
		await expect(start([{ kind: "invites", count: 5 }])).rejects.toThrow(/Invite tracking is off/);
		await expect(start([{ kind: "roles", roleIds: [GUILD], all: false }])).rejects.toThrow(/everyone role/);
		await expect(start([{ kind: "roles", roleIds: ["300000000000000009"], all: false }])).rejects.toThrow(/deleted/);
		(discord.client as { featuresOff: TestifyClient["featuresOff"] }).featuresOff = new Set(["economy"]);
		await expect(start([{ kind: "quests", count: 5 }])).rejects.toThrow(/economy is switched off/);
		expect(await Giveaway.countDocuments()).toBe(0);
	});

	it("keeps a draft off the server until somebody starts it", async () => {
		const draft = await start([], { draft: true });
		expect(draft.status).toBe("draft");
		await change(draft.id, { requirements: [{ kind: "booster" }], anyRequirement: true });
		expect(discord.send).not.toHaveBeenCalled();

		await startGiveawayNow(discord.client, discord.guild, draft.id);
		expect(saidIn(discord.send.mock.calls[0])).toContain("Boosting this server");
		expect((await findGiveaway(GUILD, draft.id))?.status).toBe("running");
	});

	/** Entries made with a reaction never pass the button, so nothing could be asked of them. */
	it("takes no requirements while the reactions on an old post still count", async () => {
		const old = await start([]);
		await Giveaway.updateOne({ _id: old.id }, { $set: { countsReactions: true } });

		await expect(change(old.id, { requirements: [{ kind: "booster" }] })).rejects.toThrow(/reactions/);
		await change(old.id, { prize: "Still changes" });
	});
});
